import { replyMatchesPreference, type PreferenceAsk } from "@/lib/question-bank";
import {
  dateIsSpecific,
  extractPlanningState,
  type ChatTurn,
  type PlanningState,
} from "@/lib/planning-state";

export type { ChatTurn };

export type AskFor = "date" | "party" | "outing" | "budget" | PreferenceAsk;

export type TurnDecision = {
  mode: "propose" | "ask";
  userTurns: number;
  descriptorCount: number;
  askFor: AskFor | null;
  choices: AskFor[];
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

  if (userTurns >= 5) {
    return { mode: "propose", userTurns, descriptorCount, askFor: null, choices: [], state };
  }

  const required = nextRequired(state, messages);
  if (required) return { mode: "ask", userTurns, descriptorCount, askFor: required, choices: [required], state };
  if (!dateIsSpecific(state) || state.partySize === null) {
    return { mode: "propose", userTurns, descriptorCount, askFor: null, choices: [], state };
  }

  if (!outingKnown(state)) {
    const lastAssistant = [...messages].reverse().find((message) => message.role === "assistant");
    if (!lastAssistant || !alreadyAsked(lastAssistant.content, "outing")) {
      return { mode: "ask", userTurns, descriptorCount, askFor: "outing", choices: ["outing"], state };
    }
    return { mode: "propose", userTurns, descriptorCount, askFor: null, choices: [], state };
  }

  const choices = openPreferences(state, messages);
  if (choices.length > 0 && preferenceCount(messages) < 2) {
    const askFor = choices[userTurns % choices.length];
    return { mode: "ask", userTurns, descriptorCount, askFor, choices, state };
  }
  return { mode: "propose", userTurns, descriptorCount, askFor: null, choices: [], state };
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
  if (topic === "drinks") return /\b(cocktails?|draft|bourbon|wine|beers?|main move)\b/i.test(userText);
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
