"use client";
import { useEffect, useState } from "react";
import {
  upcomingEvents,
  formatEventDate,
  formatEventRange,
  formatTime,
  athensNow,
} from "@/lib/events";
import { findSharedTimes, type Window, type Slot } from "@/lib/shared-time";
import { DISCLAIMER, EVENT_NOTICE, SURVEY_URL } from "@/lib/project-config";

export function EventFinder({ onPlan }: { onPlan: (text: string) => void }) {
  const [now, setNow] = useState<Date | null>(null);
  const [date, setDate] = useState(""),
    [category, setCategory] = useState(""),
    [venue, setVenue] = useState("");
  const [free, setFree] = useState(false),
    [under18, setUnder18] = useState(false);
  useEffect(() => {
    const initial = setTimeout(() => setNow(new Date()), 0);
    const timer = setInterval(() => setNow(new Date()), 60000);
    return () => {
      clearTimeout(initial);
      clearInterval(timer);
    };
  }, []);
  const events = now
    ? upcomingEvents({ date, category, venue, free, under18 }, now)
    : [];
  return (
    <section className="tool-panel">
      <span className="eyebrow">
        A LITTLE LESS SCROLLING. A LOT MORE GOING.
      </span>
      <h1>Find your next good time.</h1>
      <p>
        {EVENT_NOTICE}. These are selected listings supplied for the class
        project, not a live or complete event calendar.
      </p>
      <div className="tool-grid">
        <label>
          Date
          <input
            type="date"
            min="2026-01-01"
            max="2026-12-31"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
        <label>
          What sounds fun?
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="">All event types</option>
            <option value="music">Live music</option>
            <option value="sports">Sports / wrestling</option>
            <option value="comedy">Comedy</option>
            <option value="tailgate">Tailgate experiences</option>
            <option value="tour">Tours</option>
          </select>
        </label>
        <label>
          Venue
          <select value={venue} onChange={(e) => setVenue(e.target.value)}>
            <option value="">All venues</option>
            <option>Akins Ford Arena</option>
            <option>Georgia Theatre</option>
            <option>Stegeman Coliseum</option>
            <option>Sanford Stadium</option>
            <option>Dan Magill Tennis Complex</option>
            <option>Gabrielsen Natatorium</option>
          </select>
        </label>
      </div>
      <div className="check-row">
        <label>
          <input
            type="checkbox"
            checked={free}
            onChange={(e) => setFree(e.target.checked)}
          />{" "}
          Free admission only
        </label>
        <label>
          <input
            type="checkbox"
            checked={under18}
            onChange={(e) => setUnder18(e.target.checked)}
          />{" "}
          Someone is under 18
        </label>
      </div>
      {under18 && (
        <p className="notice">
          18+ listings are hidden. For events without a listed restriction,
          confirm admission rules with the venue.
        </p>
      )}
      <div aria-live="polite">
        <p className="result-count">
          {now
            ? `${events.length} upcoming matches`
            : "Loading upcoming events…"}
        </p>
        {now && events.length === 0 && (
          <p className="notice">
            No matching upcoming events in my 2026 catalog. Try another date or
            filter. This doesn’t mean nothing is happening in Athens.
          </p>
        )}
      </div>
      <div className="event-grid">
        {events.map((event) => (
          <article key={event.id} className="event-card">
            <span className="event-date">{formatEventRange(event.date, event.endDate)}</span>
            <span className="category-tag">{event.category}</span>
            <h2>{event.name}</h2>
            <p>{event.venue} · Athens, GA</p>
            <p>
              <strong>
                {event.time
                  ? `${formatTime(event.time)} Eastern`
                  : "Time not provided — check with venue"}
              </strong>
            </p>
            {event.theme && <p>{event.theme}</p>}
            <p>
              {event.price === 0
                ? "Free admission in supplied listing"
                : "Ticket price not provided"}
            </p>
            <p>
              {event.minAge
                ? `${event.minAge}+ admission`
                : "Age restriction not provided — confirm with venue"}
            </p>
            <small>
              {event.source}. Ticket availability is not live.
              {event.date === athensNow(now!).date && !event.time
                ? " Today’s start time is unknown; it may already have started."
                : ""}
            </small>
            {event.sourceUrl ? (
              <p>
                <a className="secondary" href={event.sourceUrl} target="_blank" rel="noreferrer">
                  Check official event source
                </a>
              </p>
            ) : null}
            <p className="disclaimer">{DISCLAIMER}</p>
            <button
              type="button"
              className="primary"
              onClick={() =>
                onPlan(
                  `Help me plan food or activities in Athens around ${event.name} at ${event.venue} on ${event.date}${event.time ? " at " + formatTime(event.time) : ""}.`,
                )
              }
            >
              Build an outing around this
            </button>
          </article>
        ))}
      </div>
    </section>
  );
}

const emptyWindow = (): Window => ({
  person: "",
  date: "",
  start: "",
  end: "",
});
export function SharedTime({ onPlan }: { onPlan: (text: string) => void }) {
  const [rows, setRows] = useState<Window[]>([emptyWindow(), emptyWindow()]);
  const [size, setSize] = useState(2),
    [duration, setDuration] = useState(60),
    [everyone, setEveryone] = useState(true);
  const [slots, setSlots] = useState<Slot[] | null>(null),
    [error, setError] = useState("");
  const reset = () => {
    setSlots(null);
    setError("");
  };
  const update = (i: number, key: keyof Window, value: string) => {
    setRows(rows.map((r, j) => (j === i ? { ...r, [key]: value } : r)));
    reset();
  };
  function compare() {
    try {
      const today = athensNow();
      if (
        rows.some(
          (r) =>
            r.date < today.date ||
            (r.date === today.date && r.start < today.time),
        )
      )
        throw new Error(
          "Use availability that starts in the future (Athens / Eastern time).",
        );
      setSlots(findSharedTimes(rows, size, everyone, duration));
      setError("");
    } catch (e) {
      setSlots(null);
      setError((e as Error).message);
    }
  }
  return (
    <section className="tool-panel">
      <span className="eyebrow">LESS “WHEN ARE YOU FREE?”</span>
      <h1>Find a time together.</h1>
      <p>
        Add each person’s available windows in{" "}
        <strong>Athens / Eastern time</strong>. Use nicknames; no appointment
        details needed. Availability stays in this page unless you choose a time
        and send it into the chat.
      </p>
      <div className="tool-grid">
        <label>
          People in the group
          <input
            type="number"
            min="2"
            max="30"
            value={size}
            onChange={(e) => {
              setSize(Number(e.target.value));
              reset();
            }}
          />
        </label>
        <label>
          Time needed
          <select
            value={duration}
            onChange={(e) => {
              setDuration(Number(e.target.value));
              reset();
            }}
          >
            {[30, 60, 90, 120, 180].map((n) => (
              <option key={n} value={n}>
                {n} minutes
              </option>
            ))}
          </select>
        </label>
        <label>
          Who needs to make it?
          <select
            value={everyone ? "all" : "majority"}
            onChange={(e) => {
              setEveryone(e.target.value === "all");
              reset();
            }}
          >
            <option value="all">Everyone</option>
            <option value="majority">A majority of the group</option>
          </select>
        </label>
      </div>
      {rows.map((r, i) => (
        <fieldset className="availability-row" key={i}>
          <legend>Availability window {i + 1}</legend>
          <label>
            Nickname
            <input
              maxLength={40}
              value={r.person}
              onChange={(e) => update(i, "person", e.target.value)}
              placeholder={i === 0 ? "You" : "Friend"}
            />
          </label>
          <label>
            Date
            <input
              type="date"
              value={r.date}
              onChange={(e) => update(i, "date", e.target.value)}
            />
          </label>
          <label>
            From
            <input
              type="time"
              value={r.start}
              onChange={(e) => update(i, "start", e.target.value)}
            />
          </label>
          <label>
            Until
            <input
              type="time"
              value={r.end}
              onChange={(e) => update(i, "end", e.target.value)}
            />
          </label>
          <button
            type="button"
            className="secondary"
            aria-label={`Remove availability window ${i + 1}`}
            onClick={() => {
              setRows(rows.filter((_, j) => j !== i));
              reset();
            }}
          >
            Remove
          </button>
        </fieldset>
      ))}
      <div className="action-row">
        <button
          className="secondary"
          disabled={rows.length >= 150}
          onClick={() => {
            setRows([...rows, emptyWindow()]);
            reset();
          }}
        >
          + Add a time window
        </button>
        <button className="primary" onClick={compare}>
          Find shared times
        </button>
      </div>
      <div aria-live="polite">
        {error && <p className="error">{error}</p>}
        {slots?.length === 0 && (
          <p className="notice">
            No shared time fits yet. Try a shorter outing, add more
            availability, or allow a majority to attend.
          </p>
        )}
        {slots?.map((s, i) => (
          <article className="event-card" key={i}>
            <h2>
              {formatEventDate(s.date)} · {formatTime(s.start)}–
              {formatTime(s.end)}
            </h2>
            <p>
              Eastern time · {s.people.length}/{size} can attend:{" "}
              {s.people.join(", ")}
            </p>
            <button
              className="primary"
              onClick={() =>
                onPlan(
                  `Plan an outing in Athens on ${s.date} from ${formatTime(s.start)} to ${formatTime(s.end)} Eastern for ${s.people.length} people.`,
                )
              }
            >
              Use this time
            </button>
          </article>
        ))}
      </div>
    </section>
  );
}

export function SurveyInvite() {
  const [email, setEmail] = useState(""),
    [consent, setConsent] = useState(false),
    [busy, setBusy] = useState(false),
    [status, setStatus] = useState("");
  async function send() {
    if (!consent || busy) return;
    setBusy(true);
    setStatus("");
    try {
      const r = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, consent }),
      });
      const data = await r.json();
      setStatus(
        data.message ??
          "Email unavailable. You can still open the survey below.",
      );
    } catch {
      setStatus(
        "Could not request the email. You can still open the survey below.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="survey-panel">
      <summary>Did the plan make it out of the group chat? ↗</summary>
      <p>
        Tell us what worked and what we can improve. Open the Google Form now,
        or email yourself the link to complete after your outing.
      </p>
      <a className="primary" href={SURVEY_URL} target="_blank" rel="noreferrer">
        Open feedback survey
      </a>
      <div className="tool-grid">
        <label>
          Your email (optional)
          <input
            type="email"
            value={email}
            maxLength={200}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
          />
        </label>
      </div>
      <label className="consent">
        <input
          type="checkbox"
          checked={consent}
          onChange={(e) => setConsent(e.target.checked)}
        />{" "}
        Email me one survey link now. My address is sent to the email provider
        for delivery; this is separate from saving my chat.
      </label>
      <button
        className="secondary"
        type="button"
        disabled={!consent || !email.trim() || busy}
        onClick={send}
      >
        {busy ? "Requesting…" : "Email me the survey"}
      </button>
      <p role="status">{status}</p>
    </details>
  );
}


