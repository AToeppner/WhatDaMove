import catalog from "../data/events-2026.json";
import ugaCatalog from "../data/uga-events-2026.json";
export type LocalEvent = {
  id: string;
  name: string;
  date: string;
  endDate?: string;
  time: string | null;
  venue: string;
  city: string;
  category: string;
  theme: string;
  price: number | null;
  minAge: number | null;
  source: string;
  capturedOn: string;
  sourceUrl: string | null;
};
const allEvents: LocalEvent[] = [...catalog, ...ugaCatalog];
export function athensNow(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (name: string) => parts.find((p) => p.type === name)!.value;
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    time: `${get("hour")}:${get("minute")}`,
  };
}
export function upcomingEvents(
  filters: {
    date?: string;
    category?: string;
    venue?: string;
    free?: boolean;
    under18?: boolean;
  } = {},
  now = new Date(),
) {
  const today = athensNow(now);
  return allEvents
    .filter(
      (e) =>
        e.city === "Athens, GA" &&
        e.date.startsWith("2026-") &&
        (e.endDate ?? e.date) >= today.date &&
        !(e.date === today.date && !e.endDate && e.time && e.time <= today.time) &&
        (!filters.date || (e.date <= filters.date && (e.endDate ?? e.date) >= filters.date)) &&
        (!filters.category || e.category === filters.category) &&
        (!filters.venue || e.venue === filters.venue) &&
        (!filters.free || e.price === 0) &&
        (!filters.under18 || e.minAge === null || e.minAge < 18),
    )
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        (a.time ?? "23:59").localeCompare(b.time ?? "23:59"),
    );
}
export function formatEventDate(date: string) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(date + "T12:00:00Z"));
}
export function formatEventRange(date: string, endDate?: string | null) {
  return endDate ? `${formatEventDate(date)}–${formatEventDate(endDate)}` : formatEventDate(date);
}
export function formatTime(time: string) {
  const [h, m] = time.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`;
}


