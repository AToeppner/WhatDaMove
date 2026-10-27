import { replyMatchesPreference, type PreferenceAsk } from "@/lib/question-bank";
import {
  dateIsSpecific,
  extractPlanningState,
  type ChatTurn,
  type PlanningState,
} from "@/lib/planning-state";

export type { ChatTurn };

export type AskFor = "date" | "party" | "outing" | "budget" | PreferenceAsk;

export type Revision = "ask" | "probe" | "narrow" | "keep" | null;

export const DISLIKE_QUESTION =
  "I'm sorry to hear that, let me know what don't you like about my recommendations and I can recommend you something else.";

export type TurnDecision = {
  mode: "propose" | "ask";
  userTurns: number;
  descriptorCount: number;
  askFor: AskFor | null;
  choices: AskFor[];
  revision: Revision;
  state: PlanningState;
};

export function decideTurn(messages: ChatTurn[], now = new Date()): TurnDecision {
  const state = extractPlanningState(messages, now);
  const userTurns = messages.filter((message) => message.role === "user").length;
  const descriptorCount = [
    state.activity,
    state.company,
    state.partySize,
    state.dateText,
    state.timeText,
    state.cuisine,
    state.minimumAge,
    state.dietary,
    state.budgetAmount,
  ].filter((value) => value !== null).length;

  const revision = nextRevision(messages);
  if (revision === "ask" || revision === "keep" || revision === "probe") {
    return { mode: "ask", userTurns, descriptorCount, askFor: null, choices: [], revision, state };
  }
  if (revision === "narrow") {
    return { mode: "propose", userTurns, descriptorCount, askFor: null, choices: [], revision, state };
  }

  if (userTurns >= 5) {
    return { mode: "propose", userTurns, descriptorCount, askFor: null, choices: [], revision: null, state };
  }

  const required = nextRequired(state, messages);
  if (required) return { mode: "ask", userTurns, descriptorCount, askFor: required, choices: [required], revision: null, state };
  if (!dateIsSpecific(state) || state.partySize === null) {
    return { mode: "propose", userTurns, descriptorCount, askFor: null, choices: [], revision: null, state };
  }

  if (!outingKnown(state)) {
    const lastAssistant = [...messages].reverse().find((message) => message.role === "assistant");
    if (!lastAssistant || !alreadyAsked(lastAssistant.content, "outing")) {
      return { mode: "ask", userTurns, descriptorCount, askFor: "outing", choices: ["outing"], revision: null, state };
    }
    return { mode: "propose", userTurns, descriptorCount, askFor: null, choices: [], revision: null, state };
  }

  const choices = openPreferences(state, messages);
  if (choices.length > 0 && preferenceCount(messages) < 2) {
    const askFor = choices[userTurns % choices.length];
    return { mode: "ask", userTurns, descriptorCount, askFor, choices, revision: null, state };
  }
  return { mode: "propose", userTurns, descriptorCount, askFor: null, choices: [], revision: null, state };
}

function nextRevision(messages: ChatTurn[]): Revision {
  if (!proposalShown(messages)) return null;
  const lastUser = [...messages].reverse().find((message) => message.role === "user");
  if (!lastUser) return null;
  const text = lastUser.content;
  if (acceptsPlan(text)) return "keep";
  const asked = messages.some((message) => message.role === "assistant" && message.content.includes(DISLIKE_QUESTION));
  if (!asked && expressesDislike(text)) return "ask";
  if (!asked) return null;
  const quota = hasNarrowingDetail(feedbackText(messages)) ? 1 : 2;
  if (revisionQuestionsAsked(messages) < quota) return "probe";
  return "narrow";
}

function feedbackText(messages: ChatTurn[]) {
  const start = messages.findIndex((message) => message.role === "assistant" && proposalMessage(message.content));
  return messages
    .slice(start + 1)
    .filter((message) => message.role === "user")
    .map((message) => message.content)
    .join("\n");
}

function revisionQuestionsAsked(messages: ChatTurn[]) {
  const start = messages.findIndex((message) => message.role === "assistant" && message.content.includes(DISLIKE_QUESTION));
  if (start < 0) return 0;
  return messages.slice(start + 1).filter((message) => message.role === "assistant" && message.content.includes("?")).length;
}

function expressesDislike(text: string) {
  return (
    /\b(don'?t like|do not like|not a fan|none of (?:these|them|those)|something else|no thanks|not the move|not feeling|not for (?:me|us))\b/i.test(
      text,
    ) || /^(no|nah|nope)\b/i.test(text.trim())
  );
}

function proposalMessage(content: string) {
  return /doesn.t sound like the move|\nAddress:/i.test(content);
}

function proposalShown(messages: ChatTurn[]) {
  return messages.some((message) => message.role === "assistant" && proposalMessage(message.content));
}

function acceptsPlan(text: string) {
  return /\b(sounds good|sounds great|perfect|love (?:it|them|that|the)|let'?s (?:do|go)|we(?:'ll| will) (?:take|go)|that works|go with)\b/i.test(
    text,
  );
}

function hasNarrowingDetail(text: string) {
  return /\b(cheap|expensive|budget|upscale|fancy|quiet|loud|lively|crowded|downtown|milledge|normaltown|patio|indoors|mexican|sushi|pizza|southern|cocktails|draft|sit-down|casual|closer)\b/i.test(
    text,
  );
}

function nextRequired(state: PlanningState, messages: ChatTurn[]): AskFor | null {
  const needed: AskFor[] = [];
  if (!dateIsSpecific(state)) needed.push("date");
  if (state.partySize === null) needed.push("party");
  if (state.budgetAmount !== null && state.budgetBasis === null) needed.push("budget");
  const lastAssistant = [...messages].reverse().find((message) => message.role === "assistant");
  return needed.find((ask) => !lastAssistant || !alreadyAsked(lastAssistant.content, ask)) ?? null;
}

function outingKnown(state: PlanningState) {
  if (state.cuisine) return true;
  if (!state.activity) return false;
  return !/^(go out|going out|night out)$/.test(state.activity);
}

function openPreferences(state: PlanningState, messages: ChatTurn[]): PreferenceAsk[] {
  const userText = messages
    .filter((message) => message.role === "user")
    .map((message) => message.content)
    .join("\n");
  const assistantText = messages
    .filter((message) => message.role === "assistant")
    .map((message) => message.content)
    .join("\n");
  const open: PreferenceAsk[] = [];
  const closed = (topic: PreferenceAsk) =>
    preferenceKnown(topic, state, userText) || replyMatchesPreference(topic, assistantText);
  if (!closed("location")) open.push("location");
  if (!closed("price")) open.push("price");
  if (wantsDinner(state, userText) && !state.cuisine && !closed("cuisine")) open.push("cuisine");
  const vibeClosed =
    closed("service") ||
    closed("room") ||
    preferenceKnown("service", state, userText) ||
    preferenceKnown("room", state, userText);
  if (!vibeClosed) open.push("service", "room");
  if (wantsDrinks(state, userText) && !closed("drinks")) open.push("drinks");
  if (!closed("patio")) open.push("patio");
  if (!closed("activity")) open.push("activity");
  return open;
}

function wantsDinner(state: PlanningState, userText: string) {
  return /\bdinner\b/i.test(state.activity ?? "") || /\bdinner\b/i.test(userText);
}

function wantsDrinks(state: PlanningState, userText: string) {
  return /\b(drinks|brewery)\b/i.test(state.activity ?? "") || /\bdrinks\b/i.test(userText);
}

function preferenceKnown(topic: PreferenceAsk, state: PlanningState, userText: string) {
  if (topic === "location") {
    return /\b(downtown|milledge|normaltown|five points|campus|anywhere)\b/i.test(userText);
  }
  if (topic === "price") {
    return (
      state.budgetAmount !== null ||
      /\b(cheap|inexpensive|expensive|upscale|fancy|splurge|higher quality|high end|high-end|budget|mid-range|mid range)\b/i.test(
        userText,
      )
    );
  }
  if (topic === "cuisine") return state.cuisine !== null;
  if (topic === "service") return /\b(sit-down|sit down|casual)\b/i.test(userText);
  if (topic === "room") return /\b(quiet|lively|crowded)\b/i.test(userText);
  if (topic === "drinks") {
    return /\b(cocktails?|martinis?|draft|drafts|bourbon|whiske?y|tequila|wine|beers?|wells?|shots?|margs?|margaritas?|seltzers?|pitchers?|mimosas?|cheap drinks|fancy drinks|nice drinks|dive bar)\b/i.test(
      userText,
    );
  }
  if (topic === "patio") return /\b(patio|indoors)\b/i.test(userText);
  return /\b(pool|darts|sports|board games|live music|just the meal)\b/i.test(userText);
}

function preferenceCount(messages: ChatTurn[]) {
  return messages.filter(
    (message) =>
      message.role === "assistant" &&
      isPreferenceAskMessage(message.content),
  ).length;
}

function isPreferenceAskMessage(content: string) {
  return (
    replyMatchesPreference("location", content) ||
    replyMatchesPreference("price", content) ||
    replyMatchesPreference("cuisine", content) ||
    replyMatchesPreference("service", content) ||
    replyMatchesPreference("room", content) ||
    replyMatchesPreference("drinks", content) ||
    replyMatchesPreference("patio", content) ||
    replyMatchesPreference("activity", content)
  );
}

function alreadyAsked(content: string, ask: AskFor) {
  if (ask === "party") return /how many people are going/i.test(content);
  if (ask === "date") return /what day are you going|which day, saturday or sunday/i.test(content);
  if (ask === "budget") return /each or \$\d+ for everyone/i.test(content);
  return /what kind of outing/i.test(content);
}
