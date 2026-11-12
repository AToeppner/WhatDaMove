import { readFileSync } from "node:fs";
import path from "node:path";
import type { RecommendationCard } from "@/lib/recommendations";

export type LineupShow = {
  dateLabel: string;
  dates: string[];
  headliner: string;
  support: string | null;
  doors: string | null;
  showTime: string | null;
  price: string | null;
  age: string | null;
  ticketUrl: string | null;
};

export type LineupSource = {
  venueId: string;
  name: string;
  url: string;
  feedUrl?: string;
  reader: string;
};

export type LineupResult = {
  source: LineupSource;
  ok: boolean;
  shows: LineupShow[];
};

const LINEUP_REQUEST = /\b(live music|concerts?|lineups?|gigs?|events?|what(?:'s| is) playing)\b/i;
const MONTHS: Record<string, number> = {
  january: 1,
  february: 2,
  march: 3,
  april: 4,
  may: 5,
  june: 6,
  july: 7,
  august: 8,
  september: 9,
  october: 10,
  november: 11,
  december: 12,
};
const CACHE_MS = 6 * 60 * 60 * 1000;
const cache = new Map<string, { at: number; result: LineupResult }>();

export function lineupRequested(text: string) {
  return LINEUP_REQUEST.test(text);
}

export function lineupVenueIds() {
  return new Set(readSources().map((source) => source.venueId));
}

export function parse40WattSchedule(html: string): LineupShow[] {
  return html
    .split(/<div class="row\b/i)
    .map((row) => showFrom40WattRow(row))
    .filter((show): show is LineupShow => show !== null);
}

export function parseGeorgiaTheatreFeed(json: string): LineupShow[] {
  const parsed = JSON.parse(json) as { events?: unknown };
  if (!Array.isArray(parsed.events)) return [];
  return parsed.events.flatMap((value) => {
    if (!value || typeof value !== "object") return [];
    const event = value as {
      active?: boolean;
      private?: boolean;
      age?: string;
      eventDateTimeISO?: string;
      doorDateTime?: string;
      ticketPrice?: string | number;
      ticketPriceLow?: string | number;
      ticketing?: { url?: string };
      title?: { headlinersText?: string; supportingText?: string };
    };
    if (event.active === false || event.private === true) return [];
    const headliner = clean(event.title?.headlinersText);
    const iso = event.eventDateTimeISO ?? "";
    const date = iso.slice(0, 10);
    if (!headliner || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return [];
    return [
      {
        dateLabel: date,
        dates: [date],
        headliner,
        support: clean(event.title?.supportingText),
        doors: clock(event.doorDateTime ?? ""),
        showTime: clock(iso),
        price: dollar(event.ticketPriceLow) ?? dollar(event.ticketPrice),
        age: clean(event.age),
        ticketUrl: httpUrl(event.ticketing?.url),
      },
    ];
  });
}

export function parsePalomaEvents(html: string): LineupShow[] {
  const lines = textLines(html);
  const shows: LineupShow[] = [];
  for (let index = 0; index < lines.length; index += 1) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(lines[index])) continue;
    const date = lines[index];
    let headliner = "";
    const details: string[] = [];
    for (let next = index + 1; next < lines.length; next += 1) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(lines[next])) break;
      if (isWeekdayStamp(lines[next])) continue;
      if (!headliner) {
        headliner = lines[next];
        continue;
      }
      if (details.length < 2) details.push(lines[next]);
    }
    if (!headliner) continue;
    shows.push({
      dateLabel: date,
      dates: [date],
      headliner,
      support: details.join(". ") || null,
      doors: null,
      showTime: null,
      price: null,
      age: null,
      ticketUrl: null,
    });
  }
  return shows;
}

export async function loadLineups(text: string, now = Date.now()): Promise<LineupResult[] | null> {
  if (!lineupRequested(text)) return null;
  return Promise.all(readSources().map((source) => loadSource(source, now)));
}

export function lineupPrompt(results: LineupResult[] | null, planDate: string | null) {
  if (!results) return "";
  const blocks = results.map((result) => {
    if (!result.ok) return `${result.source.name} calendar could not be loaded. Do not name a show there.`;
    const shows = upcoming(result.shows, planDate).slice(0, 8);
    if (shows.length === 0) return `${result.source.name}: nothing listed on the calendar.`;
    const lines = shows.map((show) => `- ${showLine(show)}`);
    return `${result.source.name}:\n${lines.join("\n")}`;
  });
  return `Live lineups fetched from the venue calendars. Name a show only when it is listed here. Do not invent an artist, a time, or a price. The plan date is ${planDate ?? "not set"}; do not say a show is that night unless its date matches.\n${blocks.join("\n")}`;
}

export function withLineupNotes(cards: RecommendationCard[], results: LineupResult[] | null, planDate: string | null) {
  if (!results) return cards;
  return cards.map((card) => {
    const result = results.find((item) => item.source.name.toLowerCase() === card.name.toLowerCase());
    const note = result ? lineupCardNote(result, planDate) : null;
    if (!note) return card;
    return { ...card, description: [card.description, note].filter(Boolean).join(" ") };
  });
}

export function lineupCardNote(result: LineupResult, planDate: string | null) {
  if (!result.ok) return "The venue calendar could not be loaded, so no show is named.";
  const onDate = planDate ? result.shows.filter((show) => show.dates.includes(planDate)) : [];
  if (planDate && onDate.length === 0) return "No show listed on the venue calendar for that date.";
  const chosen = onDate.length > 0 ? onDate : result.shows.slice(0, 1);
  if (chosen.length === 0) return null;
  return chosen.map((show) => `Lineup: ${showSentence(show)}`).join(" ");
}

function showFrom40WattRow(row: string): LineupShow | null {
  const lines = textLines(row);
  let doors: string | null = null;
  let showTime: string | null = null;
  let dateLabel: string | null = null;
  const detail: string[] = [];
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (/^doors$/i.test(line) && isTime(lines[index + 1] ?? "")) {
      doors = lines[index + 1];
      continue;
    }
    if (/^show$/i.test(line) && isTime(lines[index + 1] ?? "")) {
      showTime = lines[index + 1];
      continue;
    }
    if (isDateLabel(line)) {
      dateLabel = line;
      continue;
    }
    if (dateLabel && !isTime(line)) detail.push(line);
  }
  if (!dateLabel) return null;
  const priceLine = detail.find((line) => /^tickets?:/i.test(line)) ?? null;
  const body = detail.filter((line) => line !== priceLine && !/presents:?$/i.test(line));
  const headliner = body[0];
  if (!headliner) return null;
  return {
    dateLabel,
    dates: expandDates(dateLabel),
    headliner,
    support: body.slice(1).join(", ") || null,
    doors,
    showTime,
    price: priceLine ? priceLine.replace(/^tickets?:\s*/i, "") : null,
    age: null,
    ticketUrl: ticketLink(row),
  };
}

async function loadSource(source: LineupSource, now: number): Promise<LineupResult> {
  const key = `${source.reader}:${source.feedUrl || source.url}`;
  const saved = cache.get(key);
  if (saved && now - saved.at < CACHE_MS) return saved.result;
  const result = await fetchSource(source);
  if (result.ok) cache.set(key, { at: now, result });
  return result;
}

async function fetchSource(source: LineupSource): Promise<LineupResult> {
  const target = source.reader === "georgia-theatre" ? source.feedUrl : source.url;
  if (!target) return { source, ok: false, shows: [] };
  try {
    const response = await fetch(target, {
      headers: { "user-agent": "WhatDaMove/1.0 (venue calendar)" },
      signal: AbortSignal.timeout(8000),
      redirect: "follow",
    });
    if (!response.ok) {
      console.info(JSON.stringify({ event: "lineup_fetch_failed", venueId: source.venueId, status: response.status }));
      return { source, ok: false, shows: [] };
    }
    const body = await response.text();
    const parsed = parseBody(source.reader, body);
    if (!parsed) return { source, ok: false, shows: [] };
    const shows = parsed.filter((show) => show.dates.length === 0 || show.dates.some((date) => date >= todayIso()));
    return { source, ok: true, shows };
  } catch {
    console.info(JSON.stringify({ event: "lineup_fetch_failed", venueId: source.venueId, status: "error" }));
    return { source, ok: false, shows: [] };
  }
}

function parseBody(reader: string, body: string) {
  if (reader === "40-watt-schedule") return parse40WattSchedule(body);
  if (reader === "georgia-theatre") return parseGeorgiaTheatreFeed(body);
  if (reader === "paloma-events") return parsePalomaEvents(body);
  return null;
}

function readSources(): LineupSource[] {
  try {
    const parsed = JSON.parse(readFileSync(path.join(process.cwd(), "LINEUP_SOURCES.json"), "utf8")) as { sources?: unknown };
    if (!Array.isArray(parsed.sources)) return [];
    return parsed.sources.flatMap((value) => {
      if (!value || typeof value !== "object") return [];
      const source = value as Partial<LineupSource>;
      if (!source.venueId || !source.name || !source.url || !source.reader) return [];
      if (!source.url.startsWith("https://")) return [];
      return [
        {
          venueId: source.venueId,
          name: source.name,
          url: source.url,
          feedUrl: source.feedUrl?.startsWith("https://") ? source.feedUrl : undefined,
          reader: source.reader,
        },
      ];
    });
  } catch {
    return [];
  }
}

function upcoming(shows: LineupShow[], planDate: string | null) {
  const today = todayIso();
  const current = shows.filter((show) => show.dates.length === 0 || show.dates.some((date) => date >= today));
  const matching = planDate ? current.filter((show) => show.dates.includes(planDate)) : [];
  const rest = current.filter((show) => !matching.includes(show));
  return [...matching, ...rest];
}

function showLine(show: LineupShow) {
  const when = show.dates[0] ?? show.dateLabel;
  return [when, show.headliner, show.support ? `with ${show.support}` : null, show.doors ? `doors ${show.doors}` : null, show.showTime ? `show ${show.showTime}` : null, show.price, show.age]
    .filter(Boolean)
    .join("; ");
}

function showSentence(show: LineupShow) {
  const support = show.support ? `, with ${show.support}` : "";
  const times = [show.doors ? `Doors ${show.doors}` : null, show.showTime ? `show ${show.showTime}` : null].filter(Boolean).join(", ");
  return [ `${show.headliner}${support}.`, times ? `${times}.` : null, show.price ? `${show.price}.` : null, show.age ? `${show.age}.` : null ]
    .filter(Boolean)
    .join(" ");
}

function textLines(html: string) {
  return decode(html)
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

function decode(html: string) {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|h1|h2|h3|h4|li|tr)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#(\d+);/g, (_, value: string) => String.fromCharCode(Number(value)))
    .replace(/&#x([0-9a-f]+);/gi, (_, value: string) => String.fromCharCode(parseInt(value, 16)));
}

function expandDates(label: string) {
  const dates: string[] = [];
  const pattern = /\b(january|february|march|april|may|june|july|august|september|october|november|december)\s+(\d{1,2})(?:\s*[-–]\s*(\d{1,2}))?,?\s*(20\d{2})/gi;
  for (const match of label.matchAll(pattern)) {
    const month = MONTHS[match[1].toLowerCase()];
    const start = Number(match[2]);
    const end = Number(match[3] ?? match[2]);
    const year = Number(match[4]);
    for (let day = start; day <= end && day - start < 8; day += 1) {
      const date = new Date(Date.UTC(year, month - 1, day));
      if (date.getUTCMonth() !== month - 1) continue;
      dates.push(date.toISOString().slice(0, 10));
    }
  }
  return dates;
}

function isDateLabel(line: string) {
  return /\b(january|february|march|april|may|june|july|august|september|october|november|december)\b/i.test(line) && /\b20\d{2}\b/.test(line);
}

function isTime(line: string) {
  return /^\d{1,2}:\d{2}\s*(?:am|pm)$/i.test(line);
}

function isWeekdayStamp(line: string) {
  return /^(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)\s+\d{1,2}\s+[a-z]{3}$/i.test(line);
}

function clock(value: string) {
  const match = value.match(/T(\d{2}):(\d{2})/);
  if (!match) return null;
  const hour = Number(match[1]);
  const suffix = hour >= 12 ? "PM" : "AM";
  const shown = hour % 12 || 12;
  return `${shown}:${match[2]} ${suffix}`;
}

function dollar(value: unknown) {
  const amount = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : null;
  if (amount === null || !Number.isFinite(amount) || amount <= 0) return null;
  return `$${amount}`;
}

function clean(value: unknown) {
  if (typeof value !== "string") return null;
  const text = value.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
  return text || null;
}

function httpUrl(value: unknown) {
  return typeof value === "string" && value.startsWith("https://") ? value : null;
}

function ticketLink(row: string) {
  const hrefs = [...row.matchAll(/href="(https?:\/\/[^"]+)"/gi)].map((match) => match[1]);
  return hrefs.find((href) => !/\.(?:jpg|jpeg|png|webp|gif)(?:\?|$)/i.test(href)) ?? null;
}

function todayIso() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}
