import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { lineupRequested, lineupVenueIds } from "@/lib/lineups";

type Source = { url?: string; checked_on?: string; supports?: string };
type Deal = {
  name?: string;
  source_name?: string;
  days?: string[];
  time_window?: string;
  price_usd?: number;
  unit?: string;
  summary?: string;
  source_url?: string;
  checked_on?: string;
  status?: string;
  limitations?: string;
  exclusions?: string[];
};
type Sample = {
  item?: string;
  price_usd?: number;
  source_url?: string;
  checked_on?: string;
  excludes?: string[];
  status?: string;
};

type Venue = {
  id?: string;
  name?: string;
  kind?: string;
  record_status?: string;
  deals_only?: boolean;
  last_checked?: string;
  website_url?: string | null;
  verified_facts?: Record<string, unknown>;
  user_tags?: string[];
  hours?: unknown;
  deals?: Deal[];
  events?: Deal[];
  menu_price_samples?: Sample[];
  dietary_accommodations?: unknown;
  research_gaps?: string[];
  sources?: Source[];
};

export type VenueCard = {
  id: string;
  name: string;
  kind: string;
  last_checked: string | null;
  facts: Record<string, unknown>;
  hours: unknown;
  sourced_deals: Deal[];
  sourced_prices: Sample[];
  organizer_notes: string[];
  links: string[];
  websiteUrl: string | null;
  sourceUrl: string | null;
  research_gaps: string[];
};

const FILES = ["VENUE_DATA.json", "ATHENS_ADDITIONAL_VENUES.json", "ATHENS_BAR_DEALS.json"];
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const ADULT = /\b(toppers|strip club|adult entertainment|showbar)\b/i;
const ENTRY_KINDS = new Set(["bar", "adult_entertainment_bar", "brewery"]);
const UNDER21 = /\bunder 21\b|\bnot 21\b/i;

export function requiresEntryAge(kind: string) {
  return ENTRY_KINDS.has(kind);
}

let cached: VenueCard[] | null = null;
let cachedStamp = "";

function loadVenues(): VenueCard[] {
  const stamp = FILES.map((file) => {
    const full = path.join(process.cwd(), file);
    return `${full}:${statSync(full).mtimeMs}`;
  }).join("|");
  if (cached && cachedStamp === stamp) return cached;
  const cards: VenueCard[] = [];
  for (const file of FILES) {
    const parsed = JSON.parse(readFileSync(path.join(process.cwd(), file), "utf8")) as {
      venues?: Venue[];
    };
    for (const venue of parsed.venues ?? []) {
      const card = toCard(venue);
      if (!card) continue;
      const existing = cards.find((item) => item.id === card.id);
      if (existing) existing.sourced_deals.push(...card.sourced_deals);
      else if (!venue.deals_only) cards.push(card);
    }
  }
  cached = cards;
  cachedStamp = stamp;
  return cards;
}

function toCard(venue: Venue): VenueCard | null {
  if (!venue.id || !venue.name || !venue.kind) return null;
  if (venue.record_status !== "partial_verified" && venue.record_status !== "verified") return null;
  const facts = { ...(venue.verified_facts ?? {}) };
  if (Array.isArray(facts.features)) {
    facts.features = facts.features.filter(
      (feature) => typeof feature === "string" && !/\$|dollar/i.test(feature),
    );
  }
  const links = [venue.website_url, facts.menu_url, facts.reservation_url, facts.listing_url]
    .filter((link): link is string => typeof link === "string" && link.startsWith("http"));
  const sourceUrl = (venue.sources ?? []).find((source) => source.url?.startsWith("http"))?.url ?? null;
  return {
    id: venue.id,
    name: venue.name,
    kind: venue.kind,
    last_checked: venue.last_checked ?? null,
    facts,
    hours: venue.hours ?? null,
    sourced_deals: (venue.deals ?? []).filter((deal) => deal.source_url && deal.checked_on),
    sourced_prices: (venue.menu_price_samples ?? []).filter((sample) => sample.source_url && sample.checked_on),
    organizer_notes: venue.user_tags ?? [],
    links,
    websiteUrl: typeof venue.website_url === "string" && venue.website_url.startsWith("http") ? venue.website_url : null,
    sourceUrl,
    research_gaps: (venue.research_gaps ?? []).slice(0, 2),
  };
}

function blob(card: VenueCard) {
  const features = Array.isArray(card.facts.features) ? card.facts.features.join(" ") : "";
  const cuisine = Array.isArray(card.facts.cuisine) ? card.facts.cuisine.join(" ") : "";
  return [card.name, card.kind, features, cuisine].join(" ").toLowerCase();
}

export function selectVenues(userText: string, proposing: boolean): VenueCard[] {
  if (!proposing) return rankVenues(userText).named.slice(0, 3);
  return chooseRecommendationVenues(userText);
}

export function eligibleVenues(userText: string, exclude: string[] = []): VenueCard[] {
  const { pool } = rankVenues(userText);
  const text = userText.toLowerCase();
  const skipped = new Set(exclude.map((name) => name.toLowerCase()));
  const available = pool.filter((venue) => !skipped.has(venue.name.toLowerCase()));
  const filtered = available.filter((venue) => passesRequest(text, venue));
  if (filtered.length > 0) return filtered;
  if (hasHardRequest(text) || lineupRequested(text)) return [];
  return available.filter((venue) => /restaurant|cafe|brewery|pub|bar/.test(venue.kind));
}

export function offeredVenueNames(messages: Array<{ role: string; content: string }>) {
  const assistant = messages
    .filter((message) => message.role === "assistant")
    .map((message) => message.content.toLowerCase())
    .join("\n");
  return loadVenues()
    .filter((venue) => assistant.includes(venue.name.toLowerCase()))
    .map((venue) => venue.name);
}

export function resolveVenuePick(raw: unknown, eligible: VenueCard[], needed?: number): VenueCard[] | null {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > 3) return null;
  const picked: VenueCard[] = [];
  for (const value of raw) {
    if (typeof value !== "string") return null;
    const key = value.trim().toLowerCase();
    const venue = eligible.find((item) => item.id.toLowerCase() === key || item.name.toLowerCase() === key);
    if (!venue || picked.some((item) => item.id === venue.id)) return null;
    picked.push(venue);
  }
  const count = needed ?? Math.min(3, eligible.length);
  if (picked.length !== count) return null;
  return picked;
}

export function textNamesVenue(text: string) {
  const lower = text.toLowerCase();
  return loadVenues().some((venue) => lower.includes(venue.name.toLowerCase()));
}

export function chooseRecommendationVenues(
  userText: string,
  options: { limit?: number; exclude?: string[] } = {},
): VenueCard[] {
  const limit = options.limit ?? 3;
  const { ranked, pool } = rankVenues(userText);
  const text = userText.toLowerCase();
  const skipped = new Set((options.exclude ?? []).map((name) => name.toLowerCase()));
  const available = pool.filter((venue) => !skipped.has(venue.name.toLowerCase()));
  const filtered = available.filter((venue) => passesRequest(text, venue));
  if (filtered.length === 0 && (hasHardRequest(text) || lineupRequested(text))) return [];

  const allowed = new Set(filtered.map((venue) => venue.id));
  const rankedAllowed = ranked.filter((entry) => allowed.has(entry.venue.id));
  if (rankedAllowed.length > 0) return rankedAllowed.slice(0, limit).map((entry) => entry.venue);
  if (hasHardRequest(text)) return filtered.slice(0, limit);
  return available.filter((venue) => /restaurant|cafe|brewery|pub|bar/.test(venue.kind)).slice(0, limit);
}

function spokenName(name: string) {
  return name.toLowerCase().split(/\s+[—–-]\s+/)[0].trim();
}

function hasHardRequest(text: string) {
  return /\bdowntown\b|\bmilledge\b/.test(text) || wantsFood(text);
}

function wantsFood(text: string) {
  return /\b(restaurant|restaurants|dinner|lunch|brunch|food|meal)\b/.test(text) && !/\bbar\b/.test(text);
}

function passesRequest(text: string, venue: VenueCard) {
  if (lineupRequested(text) && venue.kind !== "live_music_venue" && !lineupVenueIds().has(venue.id)) return false;
  if (wantsFood(text) && !servesFood(venue)) return false;
  if (/\bdowntown\b/.test(text) && areaOf(venue) !== "downtown") return false;
  if (/\bmilledge\b/.test(text) && areaOf(venue) !== "milledge") return false;
  return true;
}

function servesFood(venue: VenueCard) {
  return /restaurant|cafe|food/.test(venue.kind);
}

function areaOf(venue: VenueCard) {
  const address = typeof venue.facts.address === "string" ? venue.facts.address.toLowerCase() : "";
  if (/milledge/.test(address)) return "milledge";
  if (/danielsville|\bs lumpkin\b|south lumpkin/.test(address)) return "other";
  if (/clayton|broad|washington|college ave|\bjackson\b|\bhull\b|\bhancock\b|\bn lumpkin\b|north lumpkin/.test(address)) {
    return "downtown";
  }
  return "other";
}

function rankVenues(userText: string) {
  const venues = loadVenues();
  const text = userText.toLowerCase();
  const allowAdult = ADULT.test(text);
  const under21 = UNDER21.test(text);
  const pool = venues.filter((venue) => {
    if (!allowAdult && venue.kind === "adult_entertainment_bar") return false;
    if (under21 && requiresEntryAge(venue.kind)) return false;
    return true;
  });
  const mentioned = pool.filter((venue) => text.includes(spokenName(venue.name)));
  // "Bourbon Cellar" also contains the bar name "Bourbon"; keep only the longer match.
  const named = mentioned.filter(
    (venue) =>
      !mentioned.some((other) => {
        const longer = spokenName(other.name);
        const shorter = spokenName(venue.name);
        return other !== venue && longer.length > shorter.length && longer.includes(shorter);
      }),
  );
  const ranked = pool
    .map((venue) => ({ venue, score: scoreVenue(text, blob(venue)) + (named.includes(venue) ? 5 : 0) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score);
  return { ranked, named, pool };
}

export function dealsForPlan(card: VenueCard, isoDate: string | null, userText = "") {
  const gameday = /\bgame ?day\b|\bgame\b|\bdawgs\b/i.test(userText);
  const day = isoDate ? WEEKDAYS[new Date(`${isoDate}T12:00:00Z`).getUTCDay()] : null;
  return card.sourced_deals.filter(
    (deal) => (!day || !deal.days || deal.days.includes(day)) && (gameday || deal.status !== "gameday_only"),
  );
}

export function venuePromptRecord(card: VenueCard, isoDate: string | null = null, userText = "") {
  const facts = { ...card.facts };
  delete facts.reservation_policy;
  delete facts.reservation_url;
  return {
    id: card.id,
    name: card.name,
    kind: card.kind,
    facts,
    hours: card.hours,
    sourced_deals: dealsForPlan(card, isoDate, userText),
    sourced_prices: card.sourced_prices,
    organizer_notes: card.organizer_notes,
  };
}

const CUISINE_HINTS: Record<string, string[]> = {
  mexican: ["mexican", "taco", "tex-mex"],
  taco: ["taco", "mexican", "tex-mex"],
  tacos: ["taco", "mexican", "tex-mex"],
  italian: ["italian"],
  sushi: ["sushi", "japanese", "hibachi"],
  japanese: ["japanese", "sushi", "hibachi"],
  southern: ["southern"],
  seafood: ["seafood", "coastal"],
};

const SCORE_SKIP = new Set([
  "want",
  "with",
  "that",
  "this",
  "from",
  "have",
  "just",
  "like",
  "some",
  "very",
  "good",
  "place",
  "going",
  "friends",
  "friday",
  "people",
  "located",
  "somewhere",
  "downtown",
  "restaurant",
  "restaurants",
  "dinner",
  "lunch",
  "brunch",
  "food",
  "meal",
  "athens",
  "georgia",
  "night",
  "your",
  "about",
  "thinking",
  "make",
  "plan",
  "help",
]);

function scoreVenue(text: string, haystack: string) {
  const words = new Set(text.match(/[a-z0-9&']+/g) ?? []);
  let score = 0;
  for (const word of words) {
    if (word.length < 4 || SCORE_SKIP.has(word)) continue;
    if (haystack.includes(word)) score += 1;
    for (const hint of CUISINE_HINTS[word] ?? []) {
      if (haystack.includes(hint)) score += 3;
    }
  }
  return score;
}
