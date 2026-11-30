import { extractPlanningState, type ChatTurn } from "@/lib/planning-state";

export type MoveDraft = {
  cardId: string;
  venueName: string;
  address: string;
  activity: string;
  date: string;
  time: string;
  finalized: boolean;
};

export type MoveField = "venue" | "address" | "activity" | "date" | "time";

const GENERIC_ACTIVITY = /^(go out|going out|night out|something else)$/i;

export function spokenVenue(name: string) {
  return name.split(/\s+[—–-]\s+/)[0].trim();
}

export function usableAddress(value: string) {
  const text = value.trim().replace(/\s+/g, " ");
  if (text.length < 8 || !/[a-z]/i.test(text)) return null;
  return text;
}

export function usableTime(value: string) {
  const text = value.trim().replace(/\s+/g, " ");
  if (!text || /^this time$/i.test(text)) return null;
  const clock = text.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)$/i);
  if (!clock) {
    if (/^(noon|midnight)$/i.test(text)) return text.toLowerCase();
    return null;
  }
  const hour = Number(clock[1]);
  const minute = clock[2] ? Number(clock[2]) : 0;
  if (hour < 1 || hour > 12 || minute > 59) return null;
  return `${hour}${clock[2] ? `:${clock[2]}` : ""} ${clock[3].toUpperCase()}`;
}

export function activityPhrase(activity: string) {
  const value = activity.trim().toLowerCase().replace(/\s+/g, " ");
  if (!value || GENERIC_ACTIVITY.test(value)) return null;
  if (value === "concert") return "a concert";
  if (value === "event" || value === "events") return "an event";
  return value;
}

export function calendarDateLabel(iso: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

export function missingMoveFields(draft: Pick<MoveDraft, "venueName" | "address" | "activity" | "date" | "time">): MoveField[] {
  const missing: MoveField[] = [];
  if (!spokenVenue(draft.venueName)) missing.push("venue");
  if (!usableAddress(draft.address)) missing.push("address");
  if (!activityPhrase(draft.activity)) missing.push("activity");
  if (!calendarDateLabel(draft.date)) missing.push("date");
  if (!usableTime(draft.time)) missing.push("time");
  return missing;
}

export function moveMessage(draft: Pick<MoveDraft, "venueName" | "address" | "activity" | "date" | "time">) {
  if (missingMoveFields(draft).length > 0) return null;
  const place = spokenVenue(draft.venueName);
  const when = calendarDateLabel(draft.date);
  const time = usableTime(draft.time);
  const going = activityPhrase(draft.activity);
  const address = usableAddress(draft.address);
  if (!place || !when || !time || !going || !address) return null;
  return [
    "We have a move! 🎉",
    "",
    `Hey everyone, we're heading to ${place} on ${when}, at ${time} for ${going}.`,
    "",
    `📍 ${address}`,
    "",
    "See y'all there!",
    "",
    "Planned with WhatDaMove.",
  ].join("\n");
}

export function uberDropoffUrl(venueName: string, address: string) {
  const destination = usableAddress(address);
  const nickname = spokenVenue(venueName);
  if (!destination || !nickname) return null;
  return `https://m.uber.com/ul/?action=setPickup&pickup=my_location&dropoff[nickname]=${encodeURIComponent(nickname)}&dropoff[formatted_address]=${encodeURIComponent(destination)}`;
}

export function directionsUrl(address: string) {
  const destination = usableAddress(address);
  if (!destination) return null;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}`;
}

export function startMove(
  card: { id: string; name: string; address?: string | null },
  messages: ChatTurn[],
  now = new Date(),
): MoveDraft {
  const state = extractPlanningState(messages, now);
  const activity = state.activity && activityPhrase(state.activity) ? state.activity.trim() : "";
  return {
    cardId: card.id,
    venueName: card.name,
    address: usableAddress(card.address ?? "") ?? "",
    activity,
    date: state.resolvedDate ?? "",
    time: usableTime(state.timeText ?? "") ?? "",
    finalized: false,
  };
}
