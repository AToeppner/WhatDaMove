import { planAvailability, type TimeWindow } from "@/lib/availability";

// Cases outside the current pasted-availability pass.
// The required suite is scripts/availability-check.ts.
// These stay separate until overnight windows, informal wording, corrections, and the other gaps are built.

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

function at(participant: string, date: string, startMinutes: number, endMinutes: number): TimeWindow {
  return { participant, date, startMinutes, endMinutes };
}

const midnight = 24 * 60;

const test7 = planAvailability(
  ["Friday:", "Alex: 5–7pm and 9–11pm", "Sam: 6–8pm and 9:30pm–midnight", "Jordan: 6:30–7pm and 10pm–midnight"].join(
    "\n",
  ),
  now,
);
check("test 7 participants", test7.participants, ["Alex", "Sam", "Jordan"]);
check("test 7 windows", test7.windows, [
  at("Alex", "2026-11-06", pm(5), pm(7)),
  at("Alex", "2026-11-06", pm(9), pm(11)),
  at("Sam", "2026-11-06", pm(6), pm(8)),
  at("Sam", "2026-11-06", pm(9, 30), midnight),
  at("Jordan", "2026-11-06", pm(6, 30), pm(7)),
  at("Jordan", "2026-11-06", pm(10), midnight),
]);
check("test 7 shared windows", test7.sharedWindows, [
  { date: "2026-11-06", startMinutes: pm(6, 30), endMinutes: pm(7) },
  { date: "2026-11-06", startMinutes: pm(10), endMinutes: pm(11) },
]);
check("test 7 selected start", test7.selectedStart, { date: "2026-11-06", minutes: pm(6, 30) });
check("test 7 clarification", test7.clarification, { kind: "none" });

const test8 = planAvailability(
  ["Friday:", "Alex: 10pm–2am", "Sam: 11pm–1am", "Jordan: 9pm–midnight"].join("\n"),
  now,
);
check("test 8 windows", test8.windows, [
  at("Alex", "2026-11-06", pm(10), 26 * 60),
  at("Sam", "2026-11-06", pm(11), 25 * 60),
  at("Jordan", "2026-11-06", pm(9), midnight),
]);
check("test 8 shared", test8.shared, { date: "2026-11-06", startMinutes: pm(11), endMinutes: midnight });
check("test 8 selected start", test8.selectedStart, { date: "2026-11-06", minutes: pm(11) });
check("test 8 clarification", test8.clarification, { kind: "none" });

const test9 = planAvailability(
  ["Alex: Friday 10pm–2am", "Sam: Saturday 12:30am–3am", "Jordan: Saturday midnight–1am"].join("\n"),
  now,
);
check("test 9 windows", test9.windows, [
  at("Alex", "2026-11-06", pm(10), 26 * 60),
  at("Sam", "2026-11-07", 30, 3 * 60),
  at("Jordan", "2026-11-07", 0, 60),
]);
check("test 9 shared", test9.shared, { date: "2026-11-07", startMinutes: 30, endMinutes: 60 });
check("test 9 selected start", test9.selectedStart, { date: "2026-11-07", minutes: 30 });
check("test 9 clarification", test9.clarification, { kind: "none" });

const test10 = planAvailability(
  [
    "Me, Alex, and Sam wanna go out Thursday.",
    "I'm free from 7 to 11 at night.",
    "Alex can do 8pm till midnight.",
    "Sam is available 6:30pm–10pm.",
  ].join("\n"),
  now,
);
check("test 10 participants", test10.participants, ["Me", "Alex", "Sam"]);
check("test 10 windows", test10.windows, [
  at("Me", "2026-11-05", pm(7), pm(11)),
  at("Alex", "2026-11-05", pm(8), midnight),
  at("Sam", "2026-11-05", pm(6, 30), pm(10)),
]);
check("test 10 shared", test10.shared, { date: "2026-11-05", startMinutes: pm(8), endMinutes: pm(10) });
check("test 10 selected start", test10.selectedStart, { date: "2026-11-05", minutes: pm(8) });
check("test 10 clarification", test10.clarification, { kind: "none" });

const test11 = planAvailability(
  ["November 6, 2026:", "Alex: 18:00–22:00", "Sam: 19:30–23:00", "Jordan: 20:00–21:30"].join("\n"),
  now,
);
check("test 11 participants", test11.participants, ["Alex", "Sam", "Jordan"]);
check("test 11 windows", test11.windows, [
  at("Alex", "2026-11-06", 18 * 60, 22 * 60),
  at("Sam", "2026-11-06", 19 * 60 + 30, 23 * 60),
  at("Jordan", "2026-11-06", 20 * 60, 21 * 60 + 30),
]);
check("test 11 shared", test11.shared, { date: "2026-11-06", startMinutes: 20 * 60, endMinutes: 21 * 60 + 30 });
check("test 11 selected start", test11.selectedStart, { date: "2026-11-06", minutes: pm(8) });
check("test 11 clarification", test11.clarification, { kind: "none" });

const test12 = planAvailability(
  ["We’re going out Friday night.", "Alex: 6pm–12pm", "Sam: 8pm–11pm", "Jordan: 9pm–12pm"].join("\n"),
  now,
);
check("test 12 windows", test12.windows, [
  at("Alex", "2026-11-06", pm(6), midnight),
  at("Sam", "2026-11-06", pm(8), pm(11)),
  at("Jordan", "2026-11-06", pm(9), midnight),
]);
check("test 12 shared", test12.shared, { date: "2026-11-06", startMinutes: pm(9), endMinutes: pm(11) });
check("test 12 selected start", test12.selectedStart, { date: "2026-11-06", minutes: pm(9) });
check("test 12 says midnight", test12.summary.toLowerCase().includes("midnight"), true);
check("test 12 clarification", test12.clarification, { kind: "none" });

const test14 = planAvailability(
  ["Alex is free Friday.", "Sam is free Friday 7–10pm.", "Jordan is free Friday 8–11pm."].join("\n"),
  now,
);
check("test 14 participants", test14.participants, ["Alex", "Sam", "Jordan"]);
check("test 14 does not invent Alex hours", test14.windows.some((window) => window.participant === "Alex"), false);
check("test 14 selected start", test14.selectedStart, null);
check("test 14 asks for Alex", test14.clarification, { kind: "missing_hours", participant: "Alex" });

const test15 = planAvailability(["Friday:", "Alex: 6–10", "Sam: 7–11", "Jordan: 8–10"].join("\n"), now);
check("test 15 selected start", test15.selectedStart, null);
check("test 15 asks am or pm", test15.clarification, { kind: "ambiguous_meridiem" });

const test16 = planAvailability(
  ["Alex: Tue–Thu 6–10pm, except Wednesday", "Sam: Wednesday and Thursday 7–11pm", "Jordan: Thursday 8pm–midnight"].join(
    "\n",
  ),
  now,
);
check("test 16 windows", test16.windows, [
  at("Alex", "2026-11-03", pm(6), pm(10)),
  at("Alex", "2026-11-05", pm(6), pm(10)),
  at("Sam", "2026-11-04", pm(7), pm(11)),
  at("Sam", "2026-11-05", pm(7), pm(11)),
  at("Jordan", "2026-11-05", pm(8), midnight),
]);
check("test 16 shared", test16.shared, { date: "2026-11-05", startMinutes: pm(8), endMinutes: pm(10) });
check("test 16 selected start", test16.selectedStart, { date: "2026-11-05", minutes: pm(8) });
check("test 16 clarification", test16.clarification, { kind: "none" });

const beforeCorrection = planAvailability(
  ["Friday:", "Alex: 6–10pm", "Sam: 7–11pm", "Jordan: 8pm–midnight"].join("\n"),
  now,
);
check("test 17 initial start", beforeCorrection.selectedStart, { date: "2026-11-06", minutes: pm(8) });
check("test 17 initial shared", beforeCorrection.shared, {
  date: "2026-11-06",
  startMinutes: pm(8),
  endMinutes: pm(10),
});
const afterCorrection = planAvailability(
  [
    { role: "user", content: ["Friday:", "Alex: 6–10pm", "Sam: 7–11pm", "Jordan: 8pm–midnight"].join("\n") },
    { role: "user", content: "Actually Alex works until 9, so change his hours to 9–11pm." },
  ],
  now,
);
check("test 17 still three people", afterCorrection.participants, ["Alex", "Sam", "Jordan"]);
check("test 17 replaced Alex", afterCorrection.windows.filter((window) => window.participant === "Alex"), [
  at("Alex", "2026-11-06", pm(9), pm(11)),
]);
check("test 17 updated start", afterCorrection.selectedStart, { date: "2026-11-06", minutes: pm(9) });
check("test 17 updated shared", afterCorrection.shared, {
  date: "2026-11-06",
  startMinutes: pm(9),
  endMinutes: pm(11),
});

const test18 = planAvailability(
  ["There are four of us going Friday.", "Alex: 6–10pm", "Sam: 7–11pm", "Jordan: 8pm–midnight"].join("\n"),
  now,
);
check("test 18 selected start", test18.selectedStart, null);
check("test 18 asks for the fourth person", test18.clarification, { kind: "missing_participant" });

const test19 = planAvailability(["October 30, 2026:", "Alex: 6–10pm", "Sam: 7–11pm"].join("\n"), now);
check("test 19 selected start", test19.selectedStart, null);
check("test 19 keeps the past date", test19.clarification, { kind: "past_date", date: "2026-10-30" });
check("test 19 windows stay on October 30", test19.windows, [
  at("Alex", "2026-10-30", pm(6), pm(10)),
  at("Sam", "2026-10-30", pm(7), pm(11)),
]);

if (failures.length > 0) {
  console.error(failures.join("\n\n"));
  process.exit(1);
}
console.log("later availability checks passed");
