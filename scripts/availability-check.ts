import { AVAILABILITY_CONFLICT_REPLY, planAvailability, type TimeWindow } from "@/lib/availability";
import { decideTurn } from "@/lib/readiness";

// Monday, November 2, 2026, 10:00 AM Eastern (EST). Passed in; the checks do not read the real clock.
const now = new Date("2026-11-02T15:00:00.000Z");
const failures: string[] = [];

function check(name: string, actual: unknown, expected: unknown) {
  const left = JSON.stringify(actual);
  const right = JSON.stringify(expected);
  if (left !== right) failures.push(`${name}\n  got ${left}\n  want ${right}`);
}

function pm(hour: number, minute = 0) {
  return ((hour % 12) + 12) * 60 + minute;
}

function am(hour: number, minute = 0) {
  return (hour % 12) * 60 + minute;
}

function at(participant: string, date: string, startMinutes: number, endMinutes: number): TimeWindow {
  return { participant, date, startMinutes, endMinutes };
}

const clock = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  weekday: "long",
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
}).formatToParts(now);
const part = (type: Intl.DateTimeFormatPartTypes) => clock.find((item) => item.type === type)?.value;
check("clock weekday", part("weekday"), "Monday");
check("clock year", part("year"), "2026");
check("clock month", part("month"), "11");
check("clock day", part("day"), "2");
check("clock hour", part("hour"), "10");
check("clock minute", part("minute"), "00");

const test1 = planAvailability(
  ["Alex is free 6pm to 10pm.", "Sam is free 7pm to 11pm.", "We want to go Friday."].join("\n"),
  now,
);
check("test 1 participants", test1.participants, ["Alex", "Sam"]);
check("test 1 windows", test1.windows, [
  at("Alex", "2026-11-06", pm(6), pm(10)),
  at("Sam", "2026-11-06", pm(7), pm(11)),
]);
check("test 1 shared windows", test1.sharedWindows, [{ date: "2026-11-06", startMinutes: pm(7), endMinutes: pm(10) }]);
check("test 1 selected start", test1.selectedStart, { date: "2026-11-06", minutes: pm(7) });
check("test 1 clarification", test1.clarification, { kind: "none" });
check("test 1 summary names the day", test1.summary.includes("Friday, November 6"), true);
check("test 1 summary names the start", test1.summary.includes("7pm"), true);
check("test 1 summary names the shared end", test1.summary.includes("10pm"), true);
check("test 1 is not a reservation", test1.proposesReservation, false);

const test2 = planAvailability(
  ["Alex: Tue–Thu 6pm–midnight", "Sam: Wed–Sat 6–10pm", "Jordan: Thu–Sun 8pm–midnight"].join("\n"),
  now,
);
const midnight = 24 * 60;
check("test 2 participants", test2.participants, ["Alex", "Sam", "Jordan"]);
check("test 2 windows", test2.windows, [
  at("Alex", "2026-11-03", pm(6), midnight),
  at("Alex", "2026-11-04", pm(6), midnight),
  at("Alex", "2026-11-05", pm(6), midnight),
  at("Sam", "2026-11-04", pm(6), pm(10)),
  at("Sam", "2026-11-05", pm(6), pm(10)),
  at("Sam", "2026-11-06", pm(6), pm(10)),
  at("Sam", "2026-11-07", pm(6), pm(10)),
  at("Jordan", "2026-11-05", pm(8), midnight),
  at("Jordan", "2026-11-06", pm(8), midnight),
  at("Jordan", "2026-11-07", pm(8), midnight),
  at("Jordan", "2026-11-08", pm(8), midnight),
]);
check("test 2 shared", test2.shared, { date: "2026-11-05", startMinutes: pm(8), endMinutes: pm(10) });
check("test 2 selected start", test2.selectedStart, { date: "2026-11-05", minutes: pm(8) });
check("test 2 clarification", test2.clarification, { kind: "none" });
check("test 2 summary names Thursday", test2.summary.includes("Thursday, November 5"), true);
check("test 2 summary names 8pm", test2.summary.includes("8pm"), true);
check("test 2 is not a reservation", test2.proposesReservation, false);

const test3 = planAvailability(
  ["Alex: Tuesday 6–10pm", "Sam: Wednesday 6–10pm", "Jordan: Thursday 6–10pm"].join("\n"),
  now,
);
check("test 3 participants", test3.participants, ["Alex", "Sam", "Jordan"]);
check("test 3 windows", test3.windows, [
  at("Alex", "2026-11-03", pm(6), pm(10)),
  at("Sam", "2026-11-04", pm(6), pm(10)),
  at("Jordan", "2026-11-05", pm(6), pm(10)),
]);
check("test 3 shared", test3.shared, null);
check("test 3 selected start", test3.selectedStart, null);
check("test 3 asks for a revision", test3.clarification, { kind: "no_overlap" });
check("test 3 is not a reservation", test3.proposesReservation, false);

const test4 = planAvailability(["Friday:", "Alex: 5–7pm", "Sam: 8–10pm", "Jordan: 6–9pm"].join("\n"), now);
check("test 4 participants", test4.participants, ["Alex", "Sam", "Jordan"]);
check("test 4 windows", test4.windows, [
  at("Alex", "2026-11-06", pm(5), pm(7)),
  at("Sam", "2026-11-06", pm(8), pm(10)),
  at("Jordan", "2026-11-06", pm(6), pm(9)),
]);
check("test 4 shared", test4.shared, null);
check("test 4 selected start", test4.selectedStart, null);
check("test 4 asks for a revision", test4.clarification, { kind: "no_overlap" });

const test5 = planAvailability(["Friday:", "Alex: 6–8pm", "Sam: 7–9pm", "Jordan: 8–10pm"].join("\n"), now);
check("test 5 windows", test5.windows, [
  at("Alex", "2026-11-06", pm(6), pm(8)),
  at("Sam", "2026-11-06", pm(7), pm(9)),
  at("Jordan", "2026-11-06", pm(8), pm(10)),
]);
check("test 5 shared", test5.shared, null);
check("test 5 selected start", test5.selectedStart, null);
check("test 5 does not schedule the 8pm touch", test5.clarification, { kind: "no_overlap" });

const test6 = planAvailability(
  ["Alex: Tuesday and Thursday 6–10pm", "Sam: Tuesday and Thursday 7–9pm", "Jordan: Tuesday and Thursday 8–11pm"].join(
    "\n",
  ),
  now,
);
check("test 6 participants", test6.participants, ["Alex", "Sam", "Jordan"]);
check("test 6 windows", test6.windows, [
  at("Alex", "2026-11-03", pm(6), pm(10)),
  at("Alex", "2026-11-05", pm(6), pm(10)),
  at("Sam", "2026-11-03", pm(7), pm(9)),
  at("Sam", "2026-11-05", pm(7), pm(9)),
  at("Jordan", "2026-11-03", pm(8), pm(11)),
  at("Jordan", "2026-11-05", pm(8), pm(11)),
]);
check("test 6 shared windows", test6.sharedWindows, [
  { date: "2026-11-03", startMinutes: pm(8), endMinutes: pm(9) },
  { date: "2026-11-05", startMinutes: pm(8), endMinutes: pm(9) },
]);
check("test 6 picks the earliest day", test6.selectedStart, { date: "2026-11-03", minutes: pm(8) });
check("test 6 clarification", test6.clarification, { kind: "none" });
check("test 6 summary names Tuesday", test6.summary.includes("Tuesday, November 3"), true);
check("test 6 is not a reservation", test6.proposesReservation, false);

const test13 = planAvailability(
  ["Lunch Friday:", "Alex: 11am–1pm", "Sam: 12pm–2pm", "Jordan: 11:30am–12:30pm"].join("\n"),
  now,
);
check("test 13 participants", test13.participants, ["Alex", "Sam", "Jordan"]);
check("test 13 windows", test13.windows, [
  at("Alex", "2026-11-06", am(11), pm(1)),
  at("Sam", "2026-11-06", pm(12), pm(2)),
  at("Jordan", "2026-11-06", am(11, 30), pm(12, 30)),
]);
check("test 13 shared", test13.shared, { date: "2026-11-06", startMinutes: pm(12), endMinutes: pm(12, 30) });
check("test 13 selected start", test13.selectedStart, { date: "2026-11-06", minutes: pm(12) });
check("test 13 keeps noon", test13.summary.includes("12pm"), true);
check("test 13 does not call noon midnight", test13.summary.includes("midnight"), false);
check("test 13 clarification", test13.clarification, { kind: "none" });

const test20 = planAvailability(
  [
    "Friday:",
    "Alex: 6–10pm",
    "Sam: 7–11pm",
    "Jordan: 8pm–midnight",
    "Find us dinner and somewhere for drinks in Athens.",
  ].join("\n"),
  now,
);
check("test 20 participants", test20.participants, ["Alex", "Sam", "Jordan"]);
check("test 20 windows", test20.windows, [
  at("Alex", "2026-11-06", pm(6), pm(10)),
  at("Sam", "2026-11-06", pm(7), pm(11)),
  at("Jordan", "2026-11-06", pm(8), midnight),
]);
check("test 20 shared", test20.shared, { date: "2026-11-06", startMinutes: pm(8), endMinutes: pm(10) });
check("test 20 selected start", test20.selectedStart, { date: "2026-11-06", minutes: pm(8) });
check("test 20 clarification", test20.clarification, { kind: "none" });
check("test 20 is not a reservation", test20.proposesReservation, false);
check("test 20 does not check venue availability", test20.checksVenueAvailability, false);
check("test 20 summary names 8pm", test20.summary.includes("8pm"), true);
check("test 20 summary stays inside 10pm", test20.summary.includes("10pm"), true);

const touching = [
  "Alex: Friday 6pm–9pm",
  "Sam: Friday 8pm–midnight",
  "Jordan: Friday 7pm–10pm",
  "Taylor: Friday 9pm–11pm",
  "Everyone must attend.",
].join("\n");
const touchingPlan = planAvailability(touching, now);
check("touching participants", touchingPlan.participants, ["Alex", "Sam", "Jordan", "Taylor"]);
check("touching shared", touchingPlan.shared, null);
check("touching selected start", touchingPlan.selectedStart, null);
check("touching is no overlap", touchingPlan.clarification, { kind: "no_overlap" });
check("touching does not claim 9pm", touchingPlan.summary.includes("9pm"), false);
const touchingTurn = decideTurn([{ role: "user", content: touching }], now);
check("touching does not recommend", touchingTurn.mode, "ask");
check("touching asks for revised hours", touchingTurn.askFor, "availability");
const stillTouching = decideTurn(
  [
    { role: "user", content: touching },
    { role: "assistant", content: AVAILABILITY_CONFLICT_REPLY },
    { role: "user", content: "Taylor still can't start before 9." },
    { role: "user", content: "Nobody else can stay past 9." },
    { role: "user", content: "We all have to be there." },
    { role: "user", content: "Please just pick a place." },
  ],
  now,
);
check("later conflict still does not recommend", stillTouching.mode, "ask");
check("later conflict stays on hours", stillTouching.askFor, "availability");

const opened = [
  "Alex: Friday 6pm–9pm",
  "Sam: Friday 8pm–midnight",
  "Jordan: Friday 7pm–10pm",
  "Taylor: Friday 8pm–11pm",
  "Everyone must attend.",
].join("\n");
const openedPlan = planAvailability(opened, now);
check("opened shared", openedPlan.shared, { date: "2026-11-06", startMinutes: pm(8), endMinutes: pm(9) });
check("opened selected start", openedPlan.selectedStart, { date: "2026-11-06", minutes: pm(8) });
check("opened clarification", openedPlan.clarification, { kind: "none" });
check("opened can leave the hours question", decideTurn([{ role: "user", content: opened }], now).askFor === "availability", false);

if (failures.length > 0) {
  console.error(failures.join("\n\n"));
  process.exit(1);
}
console.log("availability checks passed");
