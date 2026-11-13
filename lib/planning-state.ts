import { AVAILABILITY_CONFLICT_REPLY } from "@/lib/availability";
import { isPreference, preferenceQuestion } from "@/lib/question-bank";

export type ChatTurn = {
  role: "user" | "assistant";
  content: string;
  topic?: string;
};

export type BudgetBasis = "per_person" | "group";

export type PlanningState = {
  activity: string | null;
  company: string | null;
  partySize: number | null;
  dateText: string | null;
  resolvedDate: string | null;
  timeText: string | null;
  cuisine: string | null;
  minimumAge: "21+" | "under21" | null;
  dietary: "none" | string | null;
  budgetAmount: number | null;
  budgetBasis: BudgetBasis | null;
  budgetGroupTotal: number | null;
  scheduleOverlap: string | null;
  scheduleConflict: boolean;
};

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const NUMBERS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
};

export function emptyPlan(): PlanningState {
  return {
    activity: null,
    company: null,
    partySize: null,
    dateText: null,
    resolvedDate: null,
    timeText: null,
    cuisine: null,
    minimumAge: null,
    dietary: null,
    budgetAmount: null,
    budgetBasis: null,
    budgetGroupTotal: null,
    scheduleOverlap: null,
    scheduleConflict: false,
  };
}

export function extractPlanningState(messages: ChatTurn[], now = new Date()): PlanningState {
  const state = emptyPlan();
  const windows: Array<{ start: number; end: number }> = [];
  for (const message of messages) {
    if (message.role !== "user") continue;
    applyMessage(state, message.content, windows);
  }
  state.resolvedDate = state.dateText ? resolveDate(state.dateText, now) : null;
  state.budgetGroupTotal = groupTotal(state);
  const overlap = intersect(windows);
  state.scheduleConflict = windows.length >= 2 && overlap === null;
  state.scheduleOverlap = overlap ? formatMinutes(overlap.start) + "-" + formatMinutes(overlap.end) : null;
  return state;
}

function applyMessage(state: PlanningState, text: string, windows: Array<{ start: number; end: number }>) {
  const specific = [...text.matchAll(/\b(dinner|lunch|brunch|breakfast|drinks|concert|live music|events?|board games|brewery)\b/gi)];
  const generic = text.match(/\b(go out|going out|night out)\b/i);
  if (specific.length > 0) state.activity = specific[specific.length - 1][1].toLowerCase();
  else if (generic) state.activity = generic[1].toLowerCase();

  const company = text.match(/\b(friends|family|parents)\b/i);
  if (company) state.company = company[1].toLowerCase();

  if (/\bunder 21\b|\bnot 21\b/i.test(text)) state.minimumAge = "under21";
  else if (/\b21\s*\+|over 21|everyone is 21/i.test(text)) state.minimumAge = "21+";

  const cuisine = text.match(
    /\b(mexican|tex-mex|tacos?|italian|sushi|japanese|hibachi|southern|seafood|pizza|latin|cuban)\b/i,
  );
  if (cuisine) state.cuisine = cuisine[1].toLowerCase();

  if (/\bno (?:food )?restrictions?\b/i.test(text)) state.dietary = "none";
  const allergy = text.match(/\ballergic to ([a-z ]+)/i);
  if (allergy) state.dietary = `allergic to ${allergy[1].trim()}`;

  const date = text.match(
    /\b(today|tonight|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday|this weekend|next weekend)\b|\b(\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?)\b/i,
  );
  if (date) {
    const raw = date[1] || date[2];
    state.dateText = raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase();
  }

  const time = text.match(/\b(\d{1,2}(?::\d{2})?\s*(?:am|pm)|this time|noon|evening)\b/i);
  if (time) state.timeText = time[1].toLowerCase();

  const size = partySizeFrom(text);
  if (size) state.partySize = size;

  const each = text.match(/\$(\d+(?:\.\d{1,2})?)\s*(each|per person|a person|apiece)/i);
  const total = text.match(/\$(\d+(?:\.\d{1,2})?)\s*(total|for everyone|for the group|altogether)/i);
  const bare = text.match(/\$(\d+(?:\.\d{1,2})?)/);
  if (each) {
    state.budgetAmount = Number(each[1]);
    state.budgetBasis = "per_person";
  } else if (total) {
    state.budgetAmount = Number(total[1]);
    state.budgetBasis = "group";
  } else if (bare && state.budgetBasis === null) {
    state.budgetAmount = Number(bare[1]);
  }

  for (const match of text.matchAll(
    /[A-Za-z]+\s+is free\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)\s*(?:to|-)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)/gi,
  )) {
    windows.push({
      start: toMinutes(Number(match[1]), Number(match[2] || 0), match[3]),
      end: toMinutes(Number(match[4]), Number(match[5] || 0), match[6]),
    });
  }
}

const COUNT_WORD = "\\d+|one|two|three|four|five|six|seven|eight|nine|ten";
const COMPANIONS = "friends|roommates|roomies|housemates|buddies";

function partySizeFrom(text: string) {
  const cleaned = text.replace(/\b21\s*\+\s*friends\b/gi, "friends");
  const includingSpeaker =
    cleaned.match(new RegExp(`\\b(?:me|i)\\s+and\\s+(?:my\\s+)?(${COUNT_WORD})\\s+(?:${COMPANIONS})\\b`, "i")) ||
    cleaned.match(new RegExp(`\\bwith\\s+my\\s+(${COUNT_WORD})\\s+(?:${COMPANIONS})\\b`, "i")) ||
    cleaned.match(new RegExp(`\\bi\\s+have\\s+(${COUNT_WORD})\\s+(?:${COMPANIONS})\\b`, "i")) ||
    cleaned.match(new RegExp(`\\bmy\\s+(${COUNT_WORD})\\s+(?:${COMPANIONS})\\s+and\\s+i\\b`, "i"));
  if (includingSpeaker) return boundedParty(wordToNumber(includingSpeaker[1]) + 1);

  const digit =
    cleaned.match(new RegExp(`\\b(${COUNT_WORD})\\s+(?:of\\s+(?:my|our|the)\\s+)?(?:friends|people|persons|guests)\\b`, "i")) ||
    cleaned.match(new RegExp(`\\b(?:party|group|family)\\s+of\\s+(${COUNT_WORD})\\b`, "i")) ||
    cleaned.match(new RegExp(`\\b(?:there\\s+are|there'?s|we(?:'re| are))\\s+(${COUNT_WORD})\\s+(?:of\\s+us|people)\\b`, "i")) ||
    cleaned.match(new RegExp(`\\b(?:the|just)\\s+(${COUNT_WORD})\\s+of\\s+us\\b`, "i")) ||
    cleaned.match(new RegExp(`\\b(${COUNT_WORD})\\s+of us\\b`, "i")) ||
    cleaned.match(new RegExp(`\\bfor\\s+(${COUNT_WORD})\\b(?!\\s*(?:dollars|bucks|everyone|the group))`, "i")) ||
    cleaned.match(/^\s*(?:just|only|about|around|it's|its)?\s*(\d{1,2})\s*\.?\s*$/i);
  if (!digit) return null;
  return boundedParty(wordToNumber(digit[1]));
}

function wordToNumber(raw: string) {
  const value = raw.toLowerCase();
  return NUMBERS[value] ?? Number(value);
}

function boundedParty(size: number) {
  if (!Number.isInteger(size) || size < 1 || size > 40) return null;
  return size;
}

function groupTotal(state: PlanningState) {
  if (state.budgetAmount === null || state.budgetBasis === null) return null;
  if (state.budgetBasis === "group") return state.budgetAmount;
  if (state.partySize === null) return null;
  return Number((state.budgetAmount * state.partySize).toFixed(2));
}

export function dateIsSpecific(state: PlanningState) {
  return state.resolvedDate !== null;
}

function resolveDate(dateText: string, now: Date) {
  const lower = dateText.toLowerCase();
  if (lower === "this weekend" || lower === "next weekend") return null;
  if (lower === "today" || lower === "tonight") return formatInNewYork(now);
  if (lower === "tomorrow") return formatInNewYork(new Date(now.getTime() + 24 * 60 * 60 * 1000));

  const numeric = lower.match(/^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?$/);
  if (numeric) return resolveNumericDate(numeric, now);

  const index = WEEKDAYS.indexOf(lower);
  if (index < 0) return null;
  const delta = (index - weekdayIndex(now) + 7) % 7;
  return formatInNewYork(new Date(now.getTime() + delta * 24 * 60 * 60 * 1000));
}

function resolveNumericDate(match: RegExpMatchArray, now: Date) {
  const month = Number(match[1]);
  const day = Number(match[2]);
  const rawYear = match[3];
  let year = rawYear ? Number(rawYear.length === 2 ? `20${rawYear}` : rawYear) : Number(formatInNewYork(now).slice(0, 4));
  if (!rawYear && `${year}-${pad(month)}-${pad(day)}` < formatInNewYork(now)) year += 1;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const iso = `${year}-${pad(month)}-${pad(day)}`;
  const check = new Date(`${iso}T12:00:00-04:00`);
  const formatted = formatInNewYork(check);
  return formatted === iso ? iso : null;
}

function formatInNewYork(date: Date) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function pad(value: number) {
  return String(value).padStart(2, "0");
}

function weekdayIndex(now: Date) {
  const name = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    weekday: "long",
  })
    .format(now)
    .toLowerCase();
  return WEEKDAYS.indexOf(name);
}

function toMinutes(hour: number, minute: number, meridiem: string) {
  const normalized = meridiem.toLowerCase();
  let clock = hour % 12;
  if (normalized === "pm") clock += 12;
  return clock * 60 + minute;
}

export function intersect(windows: Array<{ start: number; end: number }>) {
  if (windows.length === 0) return null;
  const start = Math.max(...windows.map((window) => window.start));
  const end = Math.min(...windows.map((window) => window.end));
  if (start >= end) return null;
  return { start, end };
}

function formatMinutes(minutes: number) {
  const hour = Math.floor(minutes / 60);
  const minute = minutes % 60;
  const suffix = hour >= 12 ? "pm" : "am";
  const clock = hour % 12 || 12;
  return minute === 0 ? `${clock}${suffix}` : `${clock}:${String(minute).padStart(2, "0")}${suffix}`;
}

export function heardPhrase(state: PlanningState) {
  const chunks: string[] = [];
  if (state.minimumAge === "21+" && state.activity === "go out") chunks.push("somewhere 21+ to go out");
  else if (state.minimumAge === "21+" && state.activity === "going out") chunks.push("somewhere 21+ to go out");
  else if (state.minimumAge === "21+" && state.activity) chunks.push(`${state.activity} somewhere 21+`);
  else if (state.minimumAge === "21+") chunks.push("somewhere 21+");
  else if (state.minimumAge === "under21") chunks.push("a plan that does not depend on a 21+ bar");
  else if (state.activity === "go out" || state.activity === "going out") chunks.push("to go out");
  else if (state.activity) chunks.push(state.activity);

  if (state.cuisine) chunks.push(state.cuisine);
  if (state.company) chunks.push(`with your ${state.company}`);
  if (state.dateText) {
    if (/weekend|today|tonight|tomorrow/i.test(state.dateText)) chunks.push(state.dateText.toLowerCase());
    else chunks.push(`on ${state.dateText}`);
  }
  if (state.timeText) chunks.push(`at ${state.timeText}`);
  if (state.dietary === "none") chunks.push("with no food restrictions");
  else if (state.dietary) chunks.push(`with ${state.dietary}`);
  if (state.partySize) chunks.push(`for ${state.partySize} people`);
  return chunks.length > 0 ? chunks.join(" ") : null;
}

export const ACKNOWLEDGEMENTS = [
  "Love it",
  "Okay, this already sounds fun",
  "Now we're talking",
  "That sounds like a move",
  "I like where this is going",
] as const;

function acknowledgement(heard: string, turn: number) {
  let hash = 0;
  for (const char of heard) hash = (hash + char.charCodeAt(0)) % ACKNOWLEDGEMENTS.length;
  return ACKNOWLEDGEMENTS[(hash + turn) % ACKNOWLEDGEMENTS.length];
}

export function composeFollowUp(
  state: PlanningState,
  askFor: "date" | "party" | "outing" | "budget" | "availability" | "location" | "price" | "cuisine" | "service" | "room" | "drinks" | "patio" | "activity",
  turn = 0,
) {
  if (askFor === "availability") return AVAILABILITY_CONFLICT_REPLY;
  if (state.scheduleConflict) {
    return "There isn’t a time everyone listed can make. Should we try another day?";
  }
  const question = isPreference(askFor)
    ? preferenceQuestion(askFor, state.company)
    : askFor === "date"
      ? state.dateText && /weekend/i.test(state.dateText)
        ? "Which day, Saturday or Sunday?"
        : "What day are you going?"
      : askFor === "party"
        ? "How many people are going?"
        : askFor === "budget"
          ? `Is that $${state.budgetAmount} each or $${state.budgetAmount} for everyone?`
          : "What kind of outing do you want: dinner, drinks, or something else?";
  const heard = heardPhrase(state);
  if (!heard) return question;
  // Short acknowledgement only; repeating the plan back made replies long in pilot feedback.
  return `${acknowledgement(heard, turn)}, ${question.charAt(0).toLowerCase()}${question.slice(1)}`;
}
