import OpenAI from "openai";
import { MAX_OUTPUT_TOKENS } from "@/lib/chat-limits";
import { composeFollowUp, type PlanningState } from "@/lib/planning-state";
import { isPreference, preferenceQuestion } from "@/lib/question-bank";
import { decideTurn, DISLIKE_QUESTION, type AskFor, type ChatTurn } from "@/lib/readiness";

export type { ChatTurn };
import { estimateUsd, type TokenUsage } from "@/lib/usage-ledger";
import {
  applySpokenBridges,
  assembleRecommendations,
  proposalLead,
  type RecommendationCard,
} from "@/lib/recommendations";
import { acceptLead, acceptQuestion } from "@/lib/reply-guard";
import {
  chooseRecommendationVenues,
  eligibleVenues,
  offeredVenueNames,
  resolveVenuePick,
  textNamesVenue,
  venuePromptRecord,
} from "@/lib/venues";

const QUESTION_INSTRUCTIONS = `You are WhatDaMove, a friendly planning assistant for outings in Athens, Georgia. The known plan was already taken from the organizer's messages. Write one short reply in your own words. Start with a brief acknowledgement such as \"Ok\" or \"Got it\", and do not repeat back what the organizer already said. Ask exactly one question about a fact that is still missing. If the day, night, party size, or kind of outing is already in the known plan, do not ask for it. Do not mention bookings, reservations, calling ahead, or availability. Do not name a venue. Put the reply in the reply field.`;

const PREFERENCE_INSTRUCTIONS = `You are WhatDaMove, a friendly planning assistant for outings in Athens, Georgia. Start with a brief acknowledgement such as \"Ok\" or \"Got it\" and do not repeat back what the organizer already said. Then ask exactly one allowed question, copying that question unchanged. Do not mention bookings, reservations, calling ahead, or availability. Do not name a venue.`;

const QUESTION_FOCUS: Record<"date" | "party" | "outing" | "budget", string> = {
  date: "Ask what day they are going. If they said this weekend or next weekend, ask whether they mean Saturday or Sunday.",
  party: "Ask how many people are going.",
  outing: "Ask what kind of outing they want: dinner, drinks, or something else.",
  budget: "Ask whether the dollar amount is per person or for the whole group.",
};

const RECOMMEND_INSTRUCTIONS = `You are WhatDaMove, a friendly planning assistant for outings in Athens, Georgia. You choose the venues. Pick 3 ids from the candidate list when it has at least 3 places that fit the plan and the preferences the organizer stated, such as location, price level, drinks, cuisine, and party size. If fewer than 3 candidates fit, pick every remaining candidate. Copy each id exactly. Do not pick a place because its notes are longer. Longer text is not a better match. Use sourced_prices when comparing expensive and budget options. sourced_deals are specials posted for the plan's day; when the plan is about drinks, a deal that fits is a reason to pick a place. organizer_notes are impressions, not verified prices. If a sourced price is missing, do not invent one and do not treat a long note as cheap or expensive. Write a short lead with no question mark. Then write one bridge sentence for each venue after the first. A bridge names the previous place and the next place, in the spirit of "If {previous} doesn’t sound like the move to you, try {next}." Do not mention bookings, reservations, calling, or availability. Do not name a venue that is not in the candidate list.`;

const NARROW_INSTRUCTIONS = `You are WhatDaMove, a friendly planning assistant for outings in Athens, Georgia. The organizer already rejected the earlier options. Pick exactly 1 id, the single best remaining place for the complaint in the latest message. Copy the id exactly. Do not pick a place because its notes are longer. Use sourced_prices when the complaint is about price. organizer_notes are impressions, not verified prices. Write a short lead with no question mark. Return an empty bridges array. Do not mention bookings, reservations, calling, or availability. Do not name a venue that is not in the candidate list.`;

function preferencePrompt(choices: AskFor[], company: string | null) {
  const lines = choices.filter(isPreference).map((choice) => `${choice}: ${preferenceQuestion(choice, company)}`);
  return `Choose exactly one allowed question and copy its wording unchanged. You may add a brief acknowledgement such as \"Ok\" before it, but do not restate the plan. If both service and room are allowed, choose the one that fits this conversation. Do not ask the other. Do not choose location or price every time when another allowed question would narrow this plan more. Return that question's id in questionId.\nAllowed questions:\n${lines.join("\n")}`;
}

function getClient() {
  const apiKey = process.env.OPENAI_API_KEY;
  const model = process.env.OPENAI_MODEL || "gpt-6-luna";
  if (!apiKey) throw new Error("MISSING_KEY");
  return { client: new OpenAI({ apiKey }), model };
}

function usageOf(response: { usage?: { input_tokens: number; output_tokens: number; input_tokens_details?: { cached_tokens?: number } } | null }): TokenUsage | null {
  if (!response.usage) return null;
  return {
    inputTokens: response.usage.input_tokens,
    cachedTokens: response.usage.input_tokens_details?.cached_tokens ?? 0,
    outputTokens: response.usage.output_tokens,
  };
}

export async function createPlannerReply(messages: ChatTurn[]): Promise<{
  reply: string | null;
  lead: string | null;
  recommendations: RecommendationCard[];
  model: string;
  usage: TokenUsage | null;
}> {
  const decision = decideTurn(messages);
  if (decision.state.scheduleConflict) {
    return {
      reply: composeFollowUp(decision.state, decision.askFor ?? "date", decision.userTurns),
      lead: null,
      recommendations: [],
      model: "planning-state",
      usage: null,
    };
  }
  if (decision.revision === "ask") {
    return { reply: DISLIKE_QUESTION, lead: null, recommendations: [], model: "planning-state", usage: null };
  }
  if (decision.revision === "probe") {
    return askRevision(messages, decision.state);
  }
  if (decision.revision === "keep") {
    return {
      reply: "Sounds good. I'll keep that plan.",
      lead: null,
      recommendations: [],
      model: "planning-state",
      usage: null,
    };
  }
  if (decision.mode === "ask" && decision.askFor) {
    return askLuna(messages, decision.state, decision.askFor, decision.choices, decision.userTurns);
  }
  return recommendLuna(messages, decision.state, decision.revision === "narrow");
}

async function askLuna(messages: ChatTurn[], state: PlanningState, askFor: AskFor, choices: AskFor[], turn: number) {
  const preferenceChoices = choices.filter(isPreference);
  const fallbackAsk = preferenceChoices.includes(askFor as (typeof preferenceChoices)[number])
    ? askFor
    : (preferenceChoices[0] ?? askFor);
  const fallback = composeFollowUp(state, fallbackAsk, turn);
  const preferenceTurn = preferenceChoices.length > 0;
  try {
    const { client, model } = getClient();
    const response = await client.responses.create({
      model,
      instructions: preferenceTurn
        ? `${PREFERENCE_INSTRUCTIONS}\nKnown plan: ${JSON.stringify(state)}. ${preferencePrompt(preferenceChoices, state.company)}`
        : `${QUESTION_INSTRUCTIONS}\nKnown plan: ${JSON.stringify(state)}. ${QUESTION_FOCUS[askFor as "date" | "party" | "outing" | "budget"]}`,
      input: messages.map((message) => ({ role: message.role, content: message.content })),
      max_output_tokens: MAX_OUTPUT_TOKENS,
      store: false,
      reasoning: { effort: "low" },
      text: {
        verbosity: "low",
        format: {
          type: "json_schema",
          name: "probing_question",
          strict: true,
          schema: {
            type: "object",
            additionalProperties: false,
            properties: preferenceTurn
              ? {
                  questionId: { type: "string", enum: preferenceChoices },
                  reply: { type: "string" },
                }
              : { reply: { type: "string" } },
            required: preferenceTurn ? ["questionId", "reply"] : ["reply"],
          },
        },
      },
    });
    const usage = usageOf(response);
    const parsed = JSON.parse(response.output_text) as { questionId?: unknown; reply?: unknown };
    const reply = typeof parsed.reply === "string" ? parsed.reply.trim() : "";
    const picked = preferenceChoices.find((choice) => choice === parsed.questionId) ?? fallbackAsk;
    if (!acceptQuestion(reply, state, picked) || textNamesVenue(reply)) {
      console.info(JSON.stringify({ event: "luna_fallback", reason: "question_rejected" }));
      return { reply: composeFollowUp(state, picked, turn), lead: null, recommendations: [], model, usage };
    }
    return { reply, lead: null, recommendations: [], model, usage };
  } catch (error) {
    if (error instanceof Error && error.message === "MISSING_KEY") throw error;
    console.info(JSON.stringify({ event: "luna_fallback", reason: "question_error" }));
    return { reply: fallback, lead: null, recommendations: [], model: "planning-state", usage: null };
  }
}

async function askRevision(messages: ChatTurn[], state: PlanningState) {
  const feedback = messages
    .filter((message) => message.role === "user")
    .slice(-3)
    .map((message) => message.content)
    .join(" ");
  const fallback = "What should the next place have that these did not?";
  try {
    const { client, model } = getClient();
    const response = await client.responses.create({
      model,
      instructions: `You are WhatDaMove, a friendly planning assistant for outings in Athens, Georgia. The organizer did not like the recommendations. They said: ${feedback}. Ask exactly one narrowing question about a preference that is still missing, using what they already told you. Do not ask them to repeat it. Do not ask for the day, party size, or kind of outing when those are already known. Do not name a venue. Do not mention bookings, reservations, calling, or availability. Use exactly one question mark.\nKnown plan: ${JSON.stringify(state)}.`,
      input: messages.map((message) => ({ role: message.role, content: message.content })),
      max_output_tokens: MAX_OUTPUT_TOKENS,
      store: false,
      reasoning: { effort: "low" },
      text: {
        verbosity: "low",
        format: {
          type: "json_schema",
          name: "revision_question",
          strict: true,
          schema: {
            type: "object",
            additionalProperties: false,
            properties: { reply: { type: "string" } },
            required: ["reply"],
          },
        },
      },
    });
    const usage = usageOf(response);
    const parsed = JSON.parse(response.output_text) as { reply?: unknown };
    const reply = typeof parsed.reply === "string" ? parsed.reply.trim() : "";
    if (!acceptQuestion(reply, state) || textNamesVenue(reply)) {
      console.info(JSON.stringify({ event: "luna_fallback", reason: "revision_rejected" }));
      return { reply: fallback, lead: null, recommendations: [], model, usage };
    }
    return { reply, lead: null, recommendations: [], model, usage };
  } catch (error) {
    if (error instanceof Error && error.message === "MISSING_KEY") throw error;
    console.info(JSON.stringify({ event: "luna_fallback", reason: "revision_error" }));
    return { reply: fallback, lead: null, recommendations: [], model: "planning-state", usage: null };
  }
}

async function recommendLuna(messages: ChatTurn[], state: PlanningState, narrow = false) {
  const userText = messages
    .filter((message) => message.role === "user")
    .map((message) => message.content)
    .join("\n");
  const exclude = narrow ? offeredVenueNames(messages) : [];
  const limit = narrow ? 1 : 3;
  const eligible = eligibleVenues(userText, exclude);
  if (eligible.length === 0) {
    return {
      reply: "I don’t have a place in the venue list that meets that. I won’t fill the gap with somewhere that misses the location or the kind of place you asked for.",
      lead: null,
      recommendations: [],
      model: "venue-card",
      usage: null,
    };
  }
  const fallback = chooseRecommendationVenues(userText, { limit, exclude });
  const candidates = [...eligible].sort((a, b) => a.name.localeCompare(b.name));
  const backupLead = proposalLead(state);
  const needed = Math.min(limit, eligible.length);
  try {
    const { client, model } = getClient();
    const response = await client.responses.create({
      model,
      instructions: `${narrow ? NARROW_INSTRUCTIONS : RECOMMEND_INSTRUCTIONS}\nPlan: ${JSON.stringify(state)}. Candidates:\n${JSON.stringify(candidates.map((card) => venuePromptRecord(card, state.resolvedDate, userText)))}`,
      input: messages.map((message) => ({ role: message.role, content: message.content })),
      max_output_tokens: MAX_OUTPUT_TOKENS,
      store: false,
      reasoning: { effort: "low" },
      text: {
        verbosity: "low",
        format: {
          type: "json_schema",
          name: "recommendation_voice",
          strict: true,
          schema: {
            type: "object",
            additionalProperties: false,
            properties: {
              ids: { type: "array", items: { type: "string" } },
              lead: { type: "string" },
              bridges: { type: "array", items: { type: "string" } },
            },
            required: ["ids", "lead", "bridges"],
          },
        },
      },
    });
    const usage = usageOf(response);
    const parsed = JSON.parse(response.output_text) as { ids?: unknown; lead?: unknown; bridges?: unknown };
    const picked = resolveVenuePick(parsed.ids, eligible, needed);
    const venues = picked ?? fallback;
    const cards = assembleRecommendations(venues, state, userText);
    const spoken = typeof parsed.lead === "string" ? parsed.lead.trim() : "";
    const lead = acceptLead(spoken) ? spoken : backupLead;
    if (!picked) console.info(JSON.stringify({ event: "luna_fallback", reason: "pick_rejected" }));
    if (!acceptLead(spoken)) console.info(JSON.stringify({ event: "luna_fallback", reason: "lead_rejected" }));
    return {
      reply: null,
      lead,
      recommendations: picked ? applySpokenBridges(cards, parsed.bridges) : cards,
      model,
      usage,
    };
  } catch (error) {
    if (error instanceof Error && error.message === "MISSING_KEY") throw error;
    console.info(JSON.stringify({ event: "luna_fallback", reason: "recommend_error" }));
    return {
      reply: null,
      lead: backupLead,
      recommendations: assembleRecommendations(fallback, state, userText),
      model: "venue-card",
      usage: null,
    };
  }
}

export function costOf(usage: TokenUsage | null) {
  return usage ? estimateUsd(usage) : null;
}
