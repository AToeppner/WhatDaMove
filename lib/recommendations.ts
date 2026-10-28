import type { PlanningState } from "@/lib/planning-state";
import { BLOCKED_REPLY } from "@/lib/reply-guard";
import { dealsForPlan, requiresEntryAge, type VenueCard } from "@/lib/venues";

export type RecommendationCard = {
  name: string;
  bridge: string | null;
  description: string;
  features: string[];
  address: string | null;
  ageLine: string;
  href: string | null;
  linkLabel: "Website" | "Source" | null;
  menuHref: string | null;
  reservationHref: string | null;
};

export function recommendationBridge(index: number, names: string[]) {
  if (index === 1 && names[0] && names[1]) {
    return `If ${names[0]} doesn’t sound like the move to you, try ${names[1]}.`;
  }
  if (index >= 2 && names[index]) {
    return `If neither of those is the move, try ${names[index]}.`;
  }
  return null;
}

export function proposalLead(state: PlanningState) {
  const parts: string[] = [];
  if (state.dateText && state.resolvedDate) parts.push(`${state.dateText}, ${spokenDate(state.resolvedDate)}`);
  else if (state.dateText) parts.push(state.dateText);
  if (state.timeText) parts.push(state.timeText);
  if (state.partySize) parts.push(`${state.partySize} people`);
  if (state.company) parts.push(`with your ${state.company}`);
  if (parts.length === 0) return null;
  return `For ${parts.join(", ")}.`;
}

export function applySpokenBridges(cards: RecommendationCard[], bridges: unknown) {
  if (!Array.isArray(bridges)) return cards;
  return cards.map((card, index) => {
    if (index === 0) return card;
    const spoken = bridges[index - 1];
    if (typeof spoken !== "string" || !bridgeFits(spoken, cards, index)) return card;
    return { ...card, bridge: spoken.trim() };
  });
}

function bridgeFits(spoken: string, cards: RecommendationCard[], index: number) {
  if (BLOCKED_REPLY.test(spoken) || spoken.includes("?")) return false;
  const text = spoken.toLowerCase();
  if (!text.includes(cards[index].name.toLowerCase())) return false;
  if (index === 1 && !text.includes(cards[0].name.toLowerCase())) return false;
  return true;
}

export function assembleRecommendations(venues: VenueCard[], state: PlanningState, userText = ""): RecommendationCard[] {
  const names = venues.map((venue) => venue.name);
  return venues.map((venue, index) => {
    const href = venue.websiteUrl ?? publicLink(venue) ?? venue.sourceUrl;
    const menuHref = httpUrl(venue.facts.menu_url) ?? httpUrl(venue.facts.drink_menu_url);
    const reservationHref = httpUrl(venue.facts.reservation_url);
    return {
      name: venue.name,
      bridge: recommendationBridge(index, names),
      description: [descriptionFromNotes(venue.organizer_notes), dealLine(venue, state, userText)].filter(Boolean).join(" "),
      features: featureList(venue),
      address: typeof venue.facts.address === "string" ? venue.facts.address : null,
      ageLine: requiresEntryAge(venue.kind) ? "Must be 21+ to enter" : "Must be 21+ to drink",
      href,
      linkLabel: href ? (venue.websiteUrl ? "Website" : "Source") : null,
      menuHref,
      reservationHref,
    };
  });
}

export function recommendationTranscript(card: RecommendationCard) {
  const features = card.features.length > 0 ? `Features: ${card.features.join(", ")}` : null;
  const address = card.address ? `Address: ${card.address}` : null;
  const menu = card.menuHref ? `Menu: ${card.menuHref}` : null;
  const reservation = card.reservationHref ? `Reservation: ${card.reservationHref}` : null;
  return [card.bridge, card.name, card.ageLine, card.description, features, address, menu, reservation, card.href]
    .filter(Boolean)
    .join("\n");
}

function httpUrl(value: unknown) {
  return typeof value === "string" && value.startsWith("http") ? value : null;
}

function descriptionFromNotes(notes: string[]) {
  const sentences = notes.map(cleanNote).filter((note) => note.length > 0).map(asSentence);
  return [...new Set(sentences)].join(" ");
}

function dealLine(venue: VenueCard, state: PlanningState, userText: string) {
  const posted = venue.sourced_deals.filter((deal) => deal.source_url?.includes("athensupdate") && deal.summary);
  if (posted.length === 0) return "";
  const today = state.resolvedDate ? dealsForPlan(venue, state.resolvedDate, userText) : [];
  const match = today.find((deal) => posted.includes(deal));
  if (match) {
    const when = match.time_window ? ` (${match.time_window})` : "";
    return `${match.days?.[0] ?? "Posted"} special${when}: ${asSentence((match.summary ?? "").trim())} Posted by @athensupdate in Oct 2026; specials can change.`;
  }
  const days = [...new Set(posted.filter((deal) => deal.status !== "gameday_only").flatMap((deal) => deal.days ?? []))];
  return days.length > 0 ? `@athensupdate has posted specials here on ${listDays(days)}.` : "";
}

function listDays(days: string[]) {
  const order = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  const sorted = [...days].sort((a, b) => order.indexOf(a) - order.indexOf(b)).map((day) => `${day}s`);
  if (sorted.length <= 2) return sorted.join(" and ");
  return `${sorted.slice(0, -1).join(", ")}, and ${sorted[sorted.length - 1]}`;
}

function cleanNote(note: string) {
  return note
    .replace(/\s*\([^)]*\)\s*/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.]+$/, "");
}

function asSentence(note: string) {
  const cased = note.charAt(0).toUpperCase() + note.slice(1);
  return /[.!?]$/.test(cased) ? cased : `${cased}.`;
}

function featureList(venue: VenueCard) {
  if (!Array.isArray(venue.facts.features)) return [];
  return venue.facts.features
    .filter((feature): feature is string => typeof feature === "string" && feature.trim().length > 0)
    .map((feature) => feature.trim())
    .map((feature) => feature.charAt(0).toUpperCase() + feature.slice(1));
}

function publicLink(venue: VenueCard) {
  return venue.links.find((link) => !/reserv/i.test(link)) ?? null;
}

function spokenDate(iso: string) {
  const [year, month, day] = iso.split("-").map(Number);
  if (!year || !month || !day) return iso;
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}
