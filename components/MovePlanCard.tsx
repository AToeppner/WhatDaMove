"use client";

import { useState } from "react";
import {
  directionsUrl,
  missingMoveFields,
  moveMessage,
  uberDropoffUrl,
  type MoveDraft,
} from "@/lib/move-plan";

const FIELD_LABEL: Record<string, string> = {
  venue: "place",
  address: "address",
  activity: "what you're doing",
  date: "date",
  time: "time",
};

const buttonClass = "min-h-11 rounded-xl bg-accent px-3 py-2 text-sm font-medium text-on-accent";

export function MovePlanCard({
  draft,
  onChange,
  onFinalize,
  onEdit,
}: {
  draft: MoveDraft;
  onChange: (next: MoveDraft) => void;
  onFinalize: () => void;
  onEdit: () => void;
}) {
  const [notice, setNotice] = useState<string | null>(null);
  const missing = missingMoveFields(draft);
  const message = draft.finalized ? moveMessage(draft) : null;
  const uber = uberDropoffUrl(draft.venueName, draft.address);
  const directions = directionsUrl(draft.address);

  async function copyPlan() {
    if (!message) return;
    const copied = await writeClipboard(message);
    setNotice(copied ? "Plan copied." : "Couldn't copy that. Select the message and copy it.");
  }

  async function sharePlan() {
    if (!message) return;
    const share = navigator.share?.bind(navigator);
    if (share) {
      try {
        await share({ title: "We have a move", text: message });
        setNotice("Share sheet opened.");
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    const copied = await writeClipboard(message);
    setNotice(copied ? "Sharing isn't available here, so the plan was copied." : "Couldn't share or copy that.");
  }

  return (
    <section className="w-full rounded-xl border-2 border-accent bg-panel px-4 py-4 text-sm leading-6" aria-label="Make it the move">
      <p className="text-[11px] font-medium uppercase tracking-wide text-accent">The move</p>
      <h2 className="mt-1 text-base font-medium text-accent">Make it out the group chat</h2>
      {draft.finalized && message ? (
        <>
          <p className="mt-3 whitespace-pre-wrap">{message}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" className={buttonClass} onClick={() => void copyPlan()}>
              Copy Plan
            </button>
            <button type="button" className={buttonClass} onClick={() => void sharePlan()}>
              Share Plan
            </button>
            {uber ? (
              <a href={uber} target="_blank" rel="noreferrer" className={buttonClass}>
                Open Uber
              </a>
            ) : (
              <button type="button" className={`${buttonClass} opacity-40`} disabled>
                Open Uber
              </button>
            )}
            {directions ? (
              <a href={directions} target="_blank" rel="noreferrer" className={buttonClass}>
                Get Directions
              </a>
            ) : (
              <button type="button" className={`${buttonClass} opacity-40`} disabled>
                Get Directions
              </button>
            )}
            <button type="button" className={buttonClass} onClick={onEdit}>
              Edit Plan
            </button>
          </div>
          {!uber ? (
            <p className="mt-2 text-xs text-muted">Edit the plan and add an address before opening a ride or directions.</p>
          ) : null}
        </>
      ) : (
        <form
          className="mt-3 flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (missing.length === 0) onFinalize();
          }}
        >
          <p>
            {missing.length > 0
              ? `Add the ${missing.map((field) => FIELD_LABEL[field]).join(", ")} before this plan can be shared.`
              : "Review the plan, then lock it in."}
          </p>
          <Field label="Place" value={draft.venueName} onChange={(venueName) => onChange({ ...draft, venueName })} />
          <Field
            label="Address"
            value={draft.address}
            onChange={(address) => onChange({ ...draft, address })}
            placeholder="Street, city"
          />
          <Field
            label="What you're doing"
            value={draft.activity}
            onChange={(activity) => onChange({ ...draft, activity })}
            placeholder="dinner, drinks, live music"
          />
          <label className="flex flex-col gap-1">
            <span className="text-xs text-muted">Date</span>
            <input
              type="date"
              required
              value={draft.date}
              onChange={(event) => onChange({ ...draft, date: event.target.value })}
              className="min-h-11 rounded-xl border border-white/15 bg-transparent px-3 py-2 text-sm outline-none [color-scheme:dark]"
            />
          </label>
          <Field label="Time" value={draft.time} onChange={(time) => onChange({ ...draft, time })} placeholder="7 PM" />
          <button type="submit" className={`${buttonClass} disabled:opacity-40`} disabled={missing.length > 0}>
            Lock in the move
          </button>
        </form>
      )}
      {notice ? (
        <p className="mt-3 text-xs text-muted" role="status">
          {notice}
        </p>
      ) : null}
    </section>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-xs text-muted">{label}</span>
      <input
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        className="min-h-11 rounded-xl border border-white/15 bg-transparent px-3 py-2 text-sm outline-none placeholder:text-muted"
      />
    </label>
  );
}

async function writeClipboard(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
