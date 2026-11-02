export type ChatTurn = {
  role: "user" | "assistant";
  content: string;
};

export type TimeWindow = {
  participant: string;
  date: string;
  startMinutes: number;
  endMinutes: number;
};

export type SharedWindow = {
  date: string;
  startMinutes: number;
  endMinutes: number;
};

export type Clarification =
  | { kind: "none" }
  | { kind: "no_overlap" }
  | { kind: "missing_hours"; participant: string }
  | { kind: "ambiguous_meridiem" }
  | { kind: "missing_participant" }
  | { kind: "past_date"; date: string };

export type AvailabilityDecision = {
  participants: string[];
  windows: TimeWindow[];
  sharedWindows: SharedWindow[];
  shared: SharedWindow | null;
  selectedStart: { date: string; minutes: number } | null;
  clarification: Clarification;
  proposesReservation: false;
  checksVenueAvailability: false;
  summary: string;
};

const DAY_INDEX: Record<string, number> = {
  sunday: 0,
  sun: 0,
  monday: 1,
  mon: 1,
  tuesday: 2,
  tue: 2,
  tues: 2,
  wednesday: 3,
  wed: 3,
  thursday: 4,
  thu: 4,
  thur: 4,
  thurs: 4,
  friday: 5,
  fri: 5,
  saturday: 6,
  sat: 6,
};

const DAY_WORD =
  "sunday|saturday|friday|thursday|wednesday|tuesday|monday|thurs|thur|tues|thu|tue|wed|fri|sat|sun|mon";
const DAY_PATTERN = new RegExp(
  `\\b(${DAY_WORD})\\b(?:\\s*-\\s*(${DAY_WORD})\\b)?`,
  "gi",
);
const TIME_PATTERN =
  /(\d{1,2}(?::\d{2})?\s*(?:am|pm)?|midnight)\s*(?:to|-)\s*(\d{1,2}(?::\d{2})?\s*(?:am|pm)?|midnight)/i;

export function planAvailability(input: string | ChatTurn[], now = new Date()): AvailabilityDecision {
  const text = (typeof input === "string" ? input : input.filter((turn) => turn.role === "user").map((turn) => turn.content).join("\n"))
    .replace(/[–—]/g, "-");
  const parsed = parseWindows(text, now);
  const sharedWindows = sharedAcrossEveryone(parsed.participants, parsed.windows);
  const shared = sharedWindows[0] ?? null;
  const selectedStart = shared ? { date: shared.date, minutes: shared.startMinutes } : null;
  const groupSchedule = parsed.participants.length >= 2;
  const clarification: Clarification = groupSchedule && !shared ? { kind: "no_overlap" } : { kind: "none" };
  const decision: AvailabilityDecision = {
    participants: parsed.participants,
    windows: parsed.windows,
    sharedWindows,
    shared,
    selectedStart,
    clarification,
    proposesReservation: false,
    checksVenueAvailability: false,
    summary: "",
  };
  decision.summary = summarize(decision);
  return decision;
}

function parseWindows(text: string, now: Date) {
  const participants: string[] = [];
  const windows: TimeWindow[] = [];
  let header: number | null = null;
  const clauses: Array<{ name: string; body: string; header: number | null }> = [];

  for (const rawLine of text.split(/\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const labeled = line.match(/^([A-Za-z][A-Za-z'-]*)\s*:\s*(.+)$/);
    if (labeled && TIME_PATTERN.test(labeled[2])) {
      TIME_PATTERN.lastIndex = 0;
      remember(participants, labeled[1]);
      clauses.push({ name: labeled[1], body: labeled[2], header });
      continue;
    }
    TIME_PATTERN.lastIndex = 0;
    const free = [...line.matchAll(/\b([A-Z][a-z]+)\s+is free\s+([^.]*)/g)];
    if (free.length > 0) {
      for (const match of free) {
        remember(participants, match[1]);
        clauses.push({ name: match[1], body: match[2], header });
      }
      continue;
    }
    const heading = weekdayHeading(line);
    if (heading !== null) header = heading;
  }

  const globalDays = weekdayIndexes(text.replace(/\b[A-Z][a-z]+\s+is free\s+[^.]*/g, " ").replace(/^[A-Za-z][A-Za-z'-]*\s*:\s*.+$/gm, " "));
  const globalDates = globalDays.length === 1 ? [nextWeekday(globalDays[0], now)] : [];

  for (const clause of clauses) {
    const range = clockRange(clause.body);
    if (!range) continue;
    const own = expandDays(clause.body, now);
    const dates = own.length
      ? own
      : clause.header !== null
        ? [nextWeekday(clause.header, now)]
        : globalDates;
    for (const date of dates) {
      windows.push({ participant: clause.name, date, startMinutes: range.start, endMinutes: range.end });
    }
  }

  windows.sort((a, b) => {
    const people = participants.indexOf(a.participant) - participants.indexOf(b.participant);
    if (people !== 0) return people;
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    return a.startMinutes - b.startMinutes;
  });
  return { participants, windows };
}

function remember(participants: string[], name: string) {
  const clean = name.charAt(0).toUpperCase() + name.slice(1);
  if (!participants.includes(clean)) participants.push(clean);
}

function weekdayHeading(line: string) {
  if (TIME_PATTERN.test(line)) {
    TIME_PATTERN.lastIndex = 0;
    return null;
  }
  TIME_PATTERN.lastIndex = 0;
  const days = weekdayIndexes(line);
  return days.length === 1 ? days[0] : null;
}

function weekdayIndexes(text: string) {
  const found: number[] = [];
  for (const match of text.matchAll(new RegExp(`\\b(${DAY_WORD})\\b`, "gi"))) {
    const index = DAY_INDEX[match[1].toLowerCase()];
    if (index !== undefined && !found.includes(index)) found.push(index);
  }
  return found;
}

function expandDays(text: string, now: Date) {
  const dates: string[] = [];
  for (const match of text.matchAll(DAY_PATTERN)) {
    const start = DAY_INDEX[match[1].toLowerCase()];
    if (start === undefined) continue;
    const startDate = nextWeekday(start, now);
    if (!match[2]) {
      dates.push(startDate);
      continue;
    }
    const end = DAY_INDEX[match[2].toLowerCase()];
    if (end === undefined) continue;
    const span = (end - start + 7) % 7;
    for (let day = 0; day <= span; day += 1) dates.push(addDays(startDate, day));
  }
  return dates;
}

function clockRange(text: string) {
  const match = text.match(TIME_PATTERN);
  if (!match) return null;
  const endToken = match[2];
  const startToken = match[1];
  const endMeridiem = /am|pm/i.exec(endToken)?.[0].toLowerCase() as "am" | "pm" | undefined;
  const end = clock(endToken, null, "end");
  const startInherits = /am|pm/i.test(startToken)
    ? null
    : endToken.trim().toLowerCase() === "midnight"
      ? "pm"
      : (endMeridiem ?? null);
  const start = clock(startToken, startInherits, "start");
  if (start === null || end === null || start >= end) return null;
  return { start, end };
}

function clock(token: string, inherited: "am" | "pm" | null, role: "start" | "end") {
  const text = token.trim().toLowerCase();
  if (text === "midnight") return role === "end" ? 1440 : 0;
  const match = text.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2] ?? "0");
  const meridiem = (match[3] as "am" | "pm" | undefined) ?? inherited;
  if (!meridiem || hour < 1 || hour > 12 || minute > 59) return null;
  return ((hour % 12) + (meridiem === "pm" ? 12 : 0)) * 60 + minute;
}

function sharedAcrossEveryone(participants: string[], windows: TimeWindow[]) {
  const dates = [...new Set(windows.map((window) => window.date))].sort();
  const shared: SharedWindow[] = [];
  for (const date of dates) {
    const thatDay = windows.filter((window) => window.date === date);
    if (!participants.every((name) => thatDay.some((window) => window.participant === name))) continue;
    const startMinutes = Math.max(...thatDay.map((window) => window.startMinutes));
    const endMinutes = Math.min(...thatDay.map((window) => window.endMinutes));
    // Equal endpoints are a point in time, not a span the group can use.
    if (startMinutes >= endMinutes) continue;
    shared.push({ date, startMinutes, endMinutes });
  }
  return shared;
}

export const AVAILABILITY_CONFLICT_REPLY =
  "There isn’t a time everyone listed can make. What hours should change so the group overlaps?";

function summarize(decision: AvailabilityDecision) {
  if (decision.clarification.kind === "no_overlap") {
    return "No shared availability. Ask for revised hours before choosing an outing or a place.";
  }
  if (!decision.selectedStart || !decision.shared) return "";
  const when = speakDate(decision.selectedStart.date);
  const start = speakMinutes(decision.selectedStart.minutes);
  const end = speakMinutes(decision.shared.endMinutes);
  const day = speakWeekday(decision.shared.date);
  return `${when}, at ${start}. Shared window: ${day} ${start}–${end}.`;
}

function speakDate(iso: string) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    weekday: "long",
    month: "long",
    day: "numeric",
  }).format(easternNoon(iso));
}

function speakWeekday(iso: string) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    weekday: "long",
  }).format(easternNoon(iso));
}

function speakMinutes(minutes: number) {
  if (minutes % (24 * 60) === 0) return "midnight";
  const hour24 = Math.floor(minutes / 60) % 24;
  const minute = minutes % 60;
  const suffix = hour24 >= 12 ? "pm" : "am";
  const hour = hour24 % 12 || 12;
  return minute === 0 ? `${hour}${suffix}` : `${hour}:${String(minute).padStart(2, "0")}${suffix}`;
}

function easternNoon(iso: string) {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day, 17));
}

function nextWeekday(target: number, now: Date) {
  const today = nyDate(now);
  const delta = (target - weekdayOf(today) + 7) % 7;
  return addDays(today, delta);
}

function nyDate(now: Date) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

function weekdayOf(iso: string) {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

function addDays(iso: string, days: number) {
  const [year, month, day] = iso.split("-").map(Number);
  const shifted = new Date(Date.UTC(year, month - 1, day + days));
  return shifted.toISOString().slice(0, 10);
}
