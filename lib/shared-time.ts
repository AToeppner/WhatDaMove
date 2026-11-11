export type Window = {
  person: string;
  date: string;
  start: string;
  end: string;
};
export type Slot = {
  date: string;
  start: string;
  end: string;
  people: string[];
};
export function validDate(value: string) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !isNaN(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
  );
}
function minutes(value: string) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value))
    throw new Error("Use a valid start and end time.");
  const [h, m] = value.split(":").map(Number);
  return h * 60 + m;
}
function clock(value: number) {
  return `${String(Math.floor(value / 60)).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`;
}
export function findSharedTimes(
  windows: Window[],
  groupSize: number,
  everyone: boolean,
  duration: number,
): Slot[] {
  if (!Number.isInteger(groupSize) || groupSize < 2 || groupSize > 30)
    throw new Error("Choose a group size from 2 to 30.");
  if (!Number.isInteger(duration) || duration < 15 || duration > 720)
    throw new Error("Choose a duration from 15 to 720 minutes.");
  if (!windows.length || windows.length > 150)
    throw new Error(
      "Add availability for your group (up to 150 time windows).",
    );
  const rows = windows.map((w) => {
    const person = w.person.trim().toLowerCase();
    if (!person || person.length > 40 || !validDate(w.date))
      throw new Error("Give each window a nickname and valid date.");
    const start = minutes(w.start),
      end = minutes(w.end);
    if (end <= start)
      throw new Error(
        "End time must follow start time. Split overnight availability into separate dates.",
      );
    return { ...w, person, start, end };
  });
  const names = [...new Set(rows.map((w) => w.person))];
  if (names.length !== groupSize)
    throw new Error(
      `Enter availability for all ${groupSize} people using distinct nicknames. Currently entered: ${names.length}.`,
    );
  const minimum = everyone ? groupSize : Math.floor(groupSize / 2) + 1;
  const candidates: Slot[] = [];
  for (const date of [...new Set(rows.map((w) => w.date))].sort()) {
    const day = rows.filter((w) => w.date === date);
    // Merge each person's overlapping/adjacent windows so duplicate rows never inflate attendance.
    const merged = names.flatMap((person) => {
      const result: { person: string; start: number; end: number }[] = [];
      for (const w of day
        .filter((r) => r.person === person)
        .sort((a, b) => a.start - b.start)) {
        const last = result.at(-1);
        if (last && w.start <= last.end) last.end = Math.max(last.end, w.end);
        else result.push({ person, start: w.start, end: w.end });
      }
      return result;
    });
    for (const start of [...new Set(merged.map((w) => w.start))].sort(
      (a, b) => a - b,
    )) {
      const people = merged
        .filter((w) => w.start <= start && w.end >= start + duration)
        .map((w) => w.person)
        .sort();
      if (people.length >= minimum)
        candidates.push({
          date,
          start: clock(start),
          end: clock(start + duration),
          people,
        });
    }
  }
  return candidates
    .sort(
      (a, b) =>
        b.people.length - a.people.length ||
        a.date.localeCompare(b.date) ||
        a.start.localeCompare(b.start),
    )
    .slice(0, 3);
}


