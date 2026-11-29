import { AVAILABILITY_CONFLICT_REPLY, planAvailability } from "@/lib/availability";
import { readFileSync } from "node:fs";
import path from "node:path";
import OpenAI from "openai";
import { CHAT_MODEL, MAX_OUTPUT_TOKENS } from "@/lib/chat-limits";
import { composeFollowUp, extractPlanningState, type PlanningState } from "@/lib/planning-state";
import { answerChoices, isPreference, preferenceQuestion } from "@/lib/question-bank";
import {
  BOT_REPAIR_DISCLOSURE,
  decideTurn,
  DISLIKE_QUESTION,
  expressesFrustration,
  expressesRecommendationError,
  type AskFor,
  type ChatTurn,
} from "@/lib/readiness";

export type { ChatTurn };
import { estimateUsd, type TokenUsage } from "@/lib/usage-ledger";
import {
  applySpokenBridges,
  assembleRecommendations,
  proposalLead,
  type RecommendationCard,
} from "@/lib/recommendations";
import { lineupPrompt, loadLineups, withLineupNotes } from "@/lib/lineups";
import { acceptLead, acceptQuestion } from "@/lib/reply-guard";
import {
  chooseRecommendationVenues,
  eligibleVenues,
  offeredVenueNames,
  resolveVenuePick,
  venuePromptRecord,
} from "@/lib/venues";

const VOICE = `Sound like the upbeat friend helping the group make the plan happen: warm, bubbly, confident, and conversational. React naturally to what the organizer said before moving the plan forward. Use contractions and light playful language when it fits. Do not sound like a survey, customer-service script, or checklist. Do not overdo slang, exclamation points, emojis, or fake personal stories. Never ask for a detail that appears in Known plan.`;

const RECOMMEND_INSTRUCTIONS = `You are WhatDaMove, a planning assistant for outings in Athens, Georgia. ${VOICE} You choose the venues. Pick 3 ids from the candidate list when it has at least 3 places that fit the plan and the preferences the organizer stated, such as location, price level, drinks, cuisine, and party size. If fewer than 3 candidates fit, pick every remaining candidate. A place already recommended in this chat is omitted from the candidate list. Do not name it again. If the list is shorter because those places were removed, the lead can say so. Copy each id exactly. Do not pick a place because its notes are longer. Longer text is not a better match. Use sourced_prices when comparing expensive and budget options. sourced_deals are specials posted for the plan's day; when the plan is about drinks, a deal that fits is a reason to pick a place. organizer_notes are impressions, not verified prices. If a sourced price is missing, do not invent one and do not treat a long note as cheap or expensive. Write a lively, short lead with no question mark that connects the picks to the group's plan. Then write one bridge sentence for each venue after the first. A bridge names the previous place and the next place, in the spirit of "If {previous} doesn’t sound like the move to you, try {next}." Do not mention bookings, reservations, calling, or availability. Do not name a venue that is not in the candidate list.`;

const NARROW_INSTRUCTIONS = `You are WhatDaMove, a planning assistant for outings in Athens, Georgia. ${VOICE} The organizer already rejected the earlier options. Pick exactly 1 id, the single best remaining place for the complaint in the latest message. A place already recommended in this chat is omitted from the candidate list. Do not name it again. Copy the id exactly. Do not pick a place because its notes are longer. Use sourced_prices when the complaint is about price. organizer_notes are impressions, not verified prices. Write a short, lively lead with no question mark. Return an empty bridges array. Do not mention bookings, reservations, calling, or availability. Do not name a venue that is not in the candidate list.`;

const ERROR_REPAIR_INSTRUCTIONS = `The latest message identifies a recommendation error. Select a corrected match using the preference in that message. Do not ask the organizer to repeat information. The application adds the required bot disclosure, so use the lead only to briefly restate what you are correcting.`;

function exampleFor(ask: AskFor, state: PlanningState) {
  if (ask === "availability") return AVAILABILITY_CONFLICT_REPLY;
  if (ask === "date") {
    return state.dateText && /weekend/i.test(state.dateText) ? "Which day, Saturday or Sunday?" : "What day are you going?";
  }
  if (ask === "party") return "How many people are going?";
  if (ask === "budget") return `Is that $${state.budgetAmount ?? "that amount"} each or for everyone?`;
  if (ask === "outing") return "What kind of outing do you want: dinner, drinks, or something else?";
  if (isPreference(ask)) return preferenceQuestion(ask, state.company);
  return "What should the next place have that these did not?";
}

function choiceInstructions(state: PlanningState, allowed: AskFor[]) {
  const lines = allowed.map((ask) => `${ask}: ${exampleFor(ask, state)}`);
  return `You are WhatDaMove, a planning assistant for outings in Athens, Georgia. ${VOICE} Choose exactly one allowed topic and ask about it in your own words. First give a brief, genuine reaction to the latest message, then flow into the one useful question. The question guide is the source for the point and choices. Do not recite the whole plan, stack questions, or use generic filler such as "Got it" every turn. Put the topic id in questionId and your question in reply.\nAllowed topics:\n${lines.join("\n")}\nKnown plan: ${JSON.stringify(state)}.`;
}

function questionGuide() {
  return readFileSync(path.join(process.cwd(), "LUNA_QUESTION_EXAMPLES.md"), "utf8");
}

function getClient() {
  const apiKey = process.env.OPENAI_API_KEY;
  const model = process.env.OPENAI_MODEL || CHAT_MODEL;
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
  topic: string | null;
  choices: string[];
}> {
  const decision = decideTurn(messages);
  const attach = <T extends { topic: string | null }>(result: T) => ({
    ...result,
    choices: answerChoices(result.topic, decision.state.dateText),
  });
  if (decision.askFor === "availability" || decision.state.scheduleConflict) {
    const availability = planAvailability(messages);
    return attach(await speakQuestion(
      messages,
      `You are WhatDaMove. The organizer already listed free time, and there is no span everyone shares. A usable window requires the latest start to be earlier than the earliest end. A shared endpoint, such as one person ending at 9pm and another starting at 9pm, is not enough. Ask in your own words about changing the hours so everyone overlaps. If you already asked, follow up from what they just said. The example shows the point. Phrase it freshly and do not copy it word for word: "${AVAILABILITY_CONFLICT_REPLY}"\nParsed availability: ${JSON.stringify({ participants: availability.participants, windows: availability.windows })}`,
      AVAILABILITY_CONFLICT_REPLY,
      ["availability"],
      "availability",
    ));
  }
  if (decision.revision === "ask") {
    const response = attach(await speakQuestion(
      messages,
      `You are WhatDaMove. The organizer did not like the recommendations. Say so and ask what they want changed, in your own words. The example shows the point. Phrase it freshly and do not copy it word for word: "${DISLIKE_QUESTION}"`,
      DISLIKE_QUESTION,
      ["dislike"],
      "dislike",
    ));
    return addBotRepairDisclosure(response, messages);
  }
  if (decision.revision === "probe") {
    const feedback = messages
      .filter((message) => message.role === "user")
      .slice(-3)
      .map((message) => message.content)
      .join(" ");
    const response = attach(await speakQuestion(
      messages,
      `You are WhatDaMove. The organizer did not like the recommendations. They said: ${feedback}. Ask one follow-up in your own words about a preference that would change the next place. The example shows the point. Phrase it freshly and do not copy it word for word: "What should the next place have that these did not?"\nKnown plan: ${JSON.stringify(decision.state)}.`,
      "What should the next place have that these did not?",
      ["revision"],
      "revision",
    ));
    return addBotRepairDisclosure(response, messages);
  }
  if (decision.revision === "keep") {
    return attach({
      reply: "Sounds good. I'll keep that plan.",
      lead: null,
      recommendations: [],
      model: "planning-state",
      usage: null,
      topic: null,
    });
  }
  if (decision.mode === "ask" && decision.askFor) {
    const allowed = decision.choices.length > 0 ? decision.choices : [decision.askFor];
    return attach(await speakQuestion(
      messages,
      choiceInstructions(decision.state, allowed),
      composeFollowUp(decision.state, decision.askFor, decision.userTurns),
      allowed,
      decision.askFor,
    ));
  }
  const recommendation = await recommendLuna(messages, decision.state, decision.revision === "narrow");
  return attach({ ...recommendation, topic: null });
}

async function speakQuestion(
  messages: ChatTurn[],
  instructions: string,
  fallback: string,
  allowed: string[],
  fallbackTopic: string,
) {
  const state = extractPlanningState(messages);
  const canned = {
    reply: fallback,
    lead: null,
    recommendations: [] as RecommendationCard[],
    model: "planning-state",
    usage: null,
    topic: fallbackTopic,
  };
  try {
    const { client, model } = getClient();
    const response = await client.responses.create({
      model,
      instructions: `${instructions}\n\nQuestion guide:\n${questionGuide()}`,
      input: messages.map((message) => ({ role: message.role, content: message.content })),
      max_output_tokens: MAX_OUTPUT_TOKENS,
      store: false,
      reasoning: { effort: "low" },
      text: {
        verbosity: "low",
        format: {
          type: "json_schema",
          name: "spoken_question",
          strict: true,
          schema: {
            type: "object",
            additionalProperties: false,
            properties: {
              questionId: { type: "string", enum: allowed },
              reply: { type: "string" },
            },
            required: ["questionId", "reply"],
          },
        },
      },
    });
    const usage = usageOf(response);
    const parsed = JSON.parse(response.output_text) as { questionId?: unknown; reply?: unknown };
    const reply = typeof parsed.reply === "string" ? parsed.reply.trim() : "";
    if (!reply) {
      console.info(JSON.stringify({ event: "luna_fallback", reason: "question_empty" }));
      return { ...canned, model, usage };
    }
    const questionId = typeof parsed.questionId === "string" ? parsed.questionId : "";
    const validatedTopic = allowed.includes(questionId) ? (questionId as AskFor) : (fallbackTopic as AskFor);
    if (!acceptQuestion(reply, state, validatedTopic)) {
      console.info(JSON.stringify({ event: "luna_fallback", reason: "question_rejected" }));
      return { ...canned, model, usage };
    }
    return {
      reply,
      lead: null,
      recommendations: [],
      model,
      usage,
      topic: validatedTopic,
    };
  } catch (error) {
    if (error instanceof Error && error.message === "MISSING_KEY") throw error;
    console.info(JSON.stringify({ event: "luna_fallback", reason: "question_error" }));
    return canned;
  }
}


async function recommendLuna(messages: ChatTurn[], state: PlanningState, narrow = false) {
  const userText = messages
    .filter((message) => message.role === "user")
    .map((message) => message.content)
    .join("\n");
  const alreadyShown = offeredVenueNames(messages);
  const latestUserText = [...messages].reverse().find((message) => message.role === "user")?.content ?? "";
  const repairingError = narrow && expressesRecommendationError(latestUserText);
  const exclude = alreadyShown;
  const limit = narrow ? 1 : 3;
  const eligible = eligibleVenues(userText, exclude);
  if (eligible.length === 0) {
    const seenBefore = alreadyShown.length > 0 && eligibleVenues(userText, []).length > 0;
    return {
      reply: seenBefore
        ? "Those are the places I have that fit. I won’t recommend the same one again."
        : "I don’t have a place in the venue list that meets that. I won’t fill the gap with somewhere that misses the location or the kind of place you asked for.",
      lead: null,
      recommendations: [],
      model: "venue-card",
      usage: null,
    };
  }
  const fallback = chooseRecommendationVenues(userText, { limit, exclude });
  const candidates = [...eligible].sort((a, b) => a.name.localeCompare(b.name));
  const backupLead = repairingError ? repairLead(state) : proposalLead(state);
  const needed = Math.min(limit, eligible.length);
  const lineups = await loadLineups(userText);
  const lineupText = lineupPrompt(lineups, state.resolvedDate);
  try {
    const { client, model } = getClient();
    const response = await client.responses.create({
      model,
      instructions: `${narrow ? NARROW_INSTRUCTIONS : RECOMMEND_INSTRUCTIONS}\n${repairingError ? `${ERROR_REPAIR_INSTRUCTIONS}\n` : ""}${alreadyShown.length > 0 ? `Already recommended, so they are not candidates: ${alreadyShown.join(", ")}.\n` : ""}${lineupText ? `${lineupText}\n` : ""}Plan: ${JSON.stringify(state)}. Candidates:\n${JSON.stringify(candidates.map((card) => venuePromptRecord(card, state.resolvedDate, userText)))}`,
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
    const cards = withLineupNotes(assembleRecommendations(venues, state, userText), lineups, state.resolvedDate);
    const spoken = typeof parsed.lead === "string" ? parsed.lead.trim() : "";
    const lead = repairingError ? repairLead(state) : acceptLead(spoken) ? spoken : backupLead;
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
      recommendations: withLineupNotes(assembleRecommendations(fallback, state, userText), lineups, state.resolvedDate),
      model: "venue-card",
      usage: null,
    };
  }
}

function addBotRepairDisclosure<T extends { reply: string | null }>(response: T, messages: ChatTurn[]): T {
  const latestUserText = [...messages].reverse().find((message) => message.role === "user")?.content ?? "";
  if (!expressesFrustration(latestUserText) && !expressesRecommendationError(latestUserText)) return response;
  const next = response.reply ?? "Tell me what missed the mark, and I’ll look for something that fits better.";
  return { ...response, reply: `${BOT_REPAIR_DISCLOSURE} ${next}` };
}

function repairLead(state: PlanningState) {
  const correction = state.cuisine
    ? `You asked for ${state.cuisine}, so I’m looking for a better match now.`
    : "I’m looking for something that better fits what you asked for now.";
  return `${BOT_REPAIR_DISCLOSURE} ${correction}`;
}

export function costOf(usage: TokenUsage | null) {
  return usage ? estimateUsd(usage) : null;
}
