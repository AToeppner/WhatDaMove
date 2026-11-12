/* eslint-disable @typescript-eslint/no-require-imports -- Standalone CommonJS test runner loading temporary transpiled modules. */
// Run with: node scripts/feature-check.cjs
const ts = require("typescript"),
  fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict"),
  os = require("node:os");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wdm-check-"));
try {
  fs.mkdirSync(path.join(tmp, "lib"));
  fs.mkdirSync(path.join(tmp, "data"));
  for (const name of ["events", "shared-time"])
    fs.writeFileSync(
      path.join(tmp, "lib", name + ".js"),
      ts.transpileModule(
        fs.readFileSync(path.join("lib", name + ".ts"), "utf8"),
        {
          compilerOptions: {
            module: ts.ModuleKind.CommonJS,
            target: ts.ScriptTarget.ES2022,
            esModuleInterop: true,
          },
        },
      ).outputText,
    );
  fs.copyFileSync(
    "data/events-2026.json",
    path.join(tmp, "data/events-2026.json"),
  );
  fs.copyFileSync(
    "data/uga-events-2026.json",
    path.join(tmp, "data/uga-events-2026.json"),
  );
  const { upcomingEvents, athensNow } = require(
    path.join(tmp, "lib/events.js"),
  );
  const { findSharedTimes } = require(path.join(tmp, "lib/shared-time.js"));
  const now = new Date("2026-10-28T19:00:00Z");
  assert.equal(upcomingEvents({}, now).length, 49);
  assert.equal(upcomingEvents({ free: true }, now).length, 5);
  assert.equal(upcomingEvents({ date: "2027-01-01" }, now).length, 0);
  assert.equal(upcomingEvents({}, new Date("2027-01-01T05:00:00Z")).length, 0);
  assert.equal(
    upcomingEvents({ date: "2026-10-28" }, new Date("2026-10-29T00:01:00Z"))
      .length,
    0,
  );
  const appSource = fs.readFileSync("components/ChatApp.tsx", "utf8");
  for (const intent of ["Plan an outing", "Find an event", "Find a shared time"])
    assert(appSource.includes(intent), `Missing intent control: ${intent}`);
  assert.equal(athensNow(new Date("2026-11-07T01:00:00Z")).date, "2026-11-06");
  assert(upcomingEvents({ under18: true }, now).every((e) => e.minAge !== 18));
  assert(
    upcomingEvents({ category: "music" }, now).every(
      (e) => e.category === "music",
    ),
  );
  assert.equal(upcomingEvents({ venue: "Georgia Theatre" }, now).length, 10);
  assert(upcomingEvents({ category: "sports" }, new Date("2026-11-11T17:00:00Z")).length > 0);
  assert.equal(
    upcomingEvents({ date: "2026-11-20", venue: "Dan Magill Tennis Complex" }, new Date("2026-11-11T17:00:00Z")).length,
    1,
  );
  const w = (person, start, end) => ({
    person,
    date: "2026-11-06",
    start,
    end,
  });
  assert.deepEqual(
    findSharedTimes(
      [w("A", "18:00", "21:00"), w("B", "19:00", "22:00")],
      2,
      true,
      60,
    )[0],
    { date: "2026-11-06", start: "19:00", end: "20:00", people: ["a", "b"] },
  );
  assert.equal(
    findSharedTimes(
      [w("A", "18:00", "19:00"), w("B", "19:00", "20:00")],
      2,
      true,
      30,
    ).length,
    0,
  );
  assert.equal(
    findSharedTimes(
      [
        w("A", "18:00", "19:00"),
        w("A", "18:30", "20:00"),
        w("B", "18:30", "21:00"),
      ],
      2,
      true,
      90,
    )[0].end,
    "20:00",
  );
  assert.equal(
    findSharedTimes(
      [
        w("A", "18:00", "20:00"),
        w("B", "18:00", "20:00"),
        w("C", "21:00", "22:00"),
      ],
      3,
      false,
      60,
    )[0].people.length,
    2,
  );
  assert.equal(
    findSharedTimes(
      [
        w("A", "18:00", "20:00"),
        w("B", "18:00", "20:00"),
        w("C", "21:00", "22:00"),
      ],
      3,
      true,
      60,
    ).length,
    0,
  );
  assert.throws(() =>
    findSharedTimes(
      [w("A", "20:00", "18:00"), w("B", "18:00", "20:00")],
      2,
      true,
      60,
    ),
  );
  assert.throws(() => findSharedTimes([w("A", "18:00", "20:00")], 2, true, 60));
  console.log("PASS: event date/filter and shared-time assertions.");
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}


