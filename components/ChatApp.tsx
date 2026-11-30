"use client";

import { FormEvent, Fragment, KeyboardEvent, useEffect, useRef, useState } from "react";
import { MovePlanCard } from "@/components/MovePlanCard";
import { EventFinder, SharedTime } from "@/components/PlanningTools";
import { Wordmark } from "@/components/Wordmark";
import { INVITE_MESSAGE, MAX_MESSAGE_CHARS, OPENING_MESSAGE } from "@/lib/chat-limits";
import { startMove, type MoveDraft } from "@/lib/move-plan";

type Role = "assistant" | "user";

type ChatMessage = {
  id: string;
  role: Role;
  content: string;
  topic?: string;
  choices?: string[];
  kind?: "recommendation";
  name?: string;
  bridge?: string | null;
  description?: string;
  features?: string[];
  address?: string | null;
  ageLine?: string | null;
  href?: string | null;
  linkLabel?: string | null;
  menuHref?: string | null;
  reservationHref?: string | null;
};

function newId() {
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

const OPENING: ChatMessage = {
  id: "opening",
  role: "assistant",
  content: OPENING_MESSAGE,
};

const REPLY_DELAY_MS = 1500;
const INTRO_DELAY_MS = 1000;
const STORAGE_KEY = "wdm_save_chat";
const EMAIL_KEY = "wdm_pilot_email";

type StorageChoice = "save" | "skip";
type EmailChoice = "skip" | string;

function cleanEmail(value: string) {
  const email = value.trim().toLowerCase();
  if (!email || email.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return email;
}

function wait(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function TypingIndicator() {
  return (
    <article
      className="mr-8 self-start rounded-2xl border border-white/8 bg-panel/70 px-4 py-3"
      aria-live="polite"
      aria-label="WhatDaMove is typing"
    >
      <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-muted">WhatDaMove</p>
      <span className="flex h-3 items-end gap-1" aria-hidden="true">
        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted [animation-delay:0ms]" />
        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted [animation-delay:150ms]" />
        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted [animation-delay:300ms]" />
      </span>
    </article>
  );
}

export function ChatApp() {
  const [mode, setMode] = useState<"outing" | "events" | "time">("outing");
  const [toolVersion, setToolVersion] = useState(0);
  const [messages, setMessages] = useState<ChatMessage[]>([OPENING]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [typing, setTyping] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [storageChoice, setStorageChoice] = useState<StorageChoice | null>(null);
  const [emailChoice, setEmailChoice] = useState<EmailChoice | null>(null);
  const [emailDraft, setEmailDraft] = useState("");
  const [move, setMove] = useState<MoveDraft | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const sendingRef = useRef(false);
  const sessionRef = useRef(0);
  const introTimer = useRef<number | null>(null);
  useEffect(() => {
    const node = listRef.current;
    if (!node) return;
    node.scrollTop = node.scrollHeight;
  }, [messages, sending, typing, move]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const saved = sessionStorage.getItem(STORAGE_KEY);
      if (saved === "save" || saved === "skip") setStorageChoice(saved);
      const email = sessionStorage.getItem(EMAIL_KEY);
      if (email === "skip" || (email && cleanEmail(email))) setEmailChoice(email);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const session = sessionRef.current;
    introTimer.current = window.setTimeout(() => {
      if (sessionRef.current !== session) return;
      setTyping(false);
      setMessages((current) => {
        if (current.some((message) => message.content === INVITE_MESSAGE)) return current;
        return [...current, { id: newId(), role: "assistant", content: INVITE_MESSAGE }];
      });
    }, INTRO_DELAY_MS);
    return () => {
      if (introTimer.current) window.clearTimeout(introTimer.current);
    };
  }, []);

  async function resetSession() {
    sessionRef.current += 1;
    setToolVersion((current) => current + 1);
    setMode("outing");
    if (introTimer.current) window.clearTimeout(introTimer.current);
    const session = sessionRef.current;
    setMessages([{ ...OPENING, id: newId() }]);
    setDraft("");
    setError(null);
    setStorageChoice(null);
    setEmailChoice(null);
    setEmailDraft("");
    setMove(null);
    sessionStorage.removeItem(STORAGE_KEY);
    sessionStorage.removeItem(EMAIL_KEY);
    setSending(false);
    sendingRef.current = false;
    setTyping(true);
    await fetch("/api/session", { method: "POST" });
    if (sessionRef.current !== session) return;
    introTimer.current = window.setTimeout(() => {
      if (sessionRef.current !== session) return;
      setTyping(false);
      setMessages((current) => [...current, { id: newId(), role: "assistant", content: INVITE_MESSAGE }]);
    }, INTRO_DELAY_MS);
    inputRef.current?.focus();
  }

  async function sendMessage(choice?: string) {
    const text = (choice ?? draft).trim();
    if (!text || sendingRef.current) return;
    if (!storageChoice) {
      setError("Choose whether this chat is saved before you send.");
      return;
    }
    if (storageChoice === "save" && !emailChoice) {
      setError("Add an email or choose Skip.");
      return;
    }

    if (text.length > MAX_MESSAGE_CHARS) {
      setError(`Keep it under ${MAX_MESSAGE_CHARS} characters. Your draft is still in the box.`);
      return;
    }

    const userMessage: ChatMessage = {
      id: newId(),
      role: "user",
      content: text,
    };

    if (introTimer.current) {
      window.clearTimeout(introTimer.current);
      introTimer.current = null;
    }
    const session = sessionRef.current;
    setError(null);
    sendingRef.current = true;
    setSending(true);
    setTyping(true);
    setDraft("");
    const history = [...messages, userMessage]
      .slice(-16)
      .map((message) =>
        message.topic ? { role: message.role, content: message.content, topic: message.topic } : { role: message.role, content: message.content },
      );
    setMessages((current) => [...current, userMessage]);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: history,
          saveChat: storageChoice === "save",
          email: storageChoice === "save" && emailChoice && emailChoice !== "skip" ? emailChoice : undefined,
        }),
      });
      const payload = (await response.json().catch(() => null)) as {
        reply?: unknown;
        lead?: unknown;
        topic?: unknown;
        choices?: unknown;
        error?: unknown;
        recommendations?: unknown;
      } | null;
      const recommendations = recommendationMessages(payload?.recommendations);
      const lead = typeof payload?.lead === "string" ? payload.lead.trim() : "";
      const reply = typeof payload?.reply === "string" ? payload.reply.trim() : "";
      const topic = typeof payload?.topic === "string" ? payload.topic : undefined;
      const choices = Array.isArray(payload?.choices)
        ? payload.choices.filter((choice): choice is string => typeof choice === "string" && choice.trim().length > 0)
        : [];
      if (!response.ok || (recommendations.length === 0 && !reply)) {
        const message =
          payload && typeof payload.error === "string"
            ? payload.error
            : "Couldn’t send that. Your draft is still here—try again.";
        throw new Error(message);
      }
      const next: ChatMessage[] = [];
      if (lead) next.push({ id: newId(), role: "assistant", content: lead });
      if (reply) {
        next.push({
          id: newId(),
          role: "assistant",
          content: reply,
          ...(topic ? { topic } : {}),
          ...(choices.length > 0 ? { choices } : {}),
        });
      }
      next.push(...recommendations);
      for (const message of next) {
        if (sessionRef.current !== session) return;
        setTyping(true);
        await wait(REPLY_DELAY_MS);
        if (sessionRef.current !== session) return;
        setMessages((current) => [...current, message]);
      }
    } catch (caught) {
      const fallback = "Couldn’t send that. Your draft is still here—try again.";
      const message = caught instanceof Error ? caught.message : "";
      setError(message.includes("draft") ? message : fallback);
      setDraft(text);
      setMessages((current) => current.filter((message) => message.id !== userMessage.id));
    } finally {
      sendingRef.current = false;
      setSending(false);
      if (sessionRef.current === session) setTyping(false);
      inputRef.current?.focus();
    }
  }

  function recommendationMessages(value: unknown): ChatMessage[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    if (!entry || typeof entry !== "object") return [];
    const card = entry as {
      name?: unknown;
      bridge?: unknown;
      description?: unknown;
      features?: unknown;
      address?: unknown;
      content?: unknown;
      ageLine?: unknown;
      href?: unknown;
      linkLabel?: unknown;
      menuHref?: unknown;
      reservationHref?: unknown;
    };
    if (typeof card.name !== "string") return [];
    const features = Array.isArray(card.features)
      ? card.features.filter((feature): feature is string => typeof feature === "string" && feature.trim().length > 0)
      : [];
    const description = typeof card.description === "string" ? card.description.trim() : "";
    const address = typeof card.address === "string" ? card.address.trim() : "";
    if (!description && features.length === 0 && !address) return [];
    const content = typeof card.content === "string" && card.content.trim() ? card.content.trim() : card.name;
    return [
      {
        id: newId(),
        role: "assistant" as const,
        kind: "recommendation" as const,
        content,
        name: card.name,
        bridge: typeof card.bridge === "string" ? card.bridge : null,
        description,
        features,
        address: address || null,
        ageLine: typeof card.ageLine === "string" ? card.ageLine : null,
        href: typeof card.href === "string" ? card.href : null,
        linkLabel: typeof card.linkLabel === "string" ? card.linkLabel : null,
        menuHref: typeof card.menuHref === "string" ? card.menuHref : null,
        reservationHref: typeof card.reservationHref === "string" ? card.reservationHref : null,
      },
    ];
  });
}

  function chooseStorage(choice: StorageChoice) {
    sessionStorage.setItem(STORAGE_KEY, choice);
    setStorageChoice(choice);
    setError(null);
    inputRef.current?.focus();
  }

  function submitEmail() {
    const email = cleanEmail(emailDraft);
    if (!email) {
      setError("Enter an email, or choose Skip.");
      return;
    }
    sessionStorage.setItem(EMAIL_KEY, email);
    setEmailChoice(email);
    setError(null);
    inputRef.current?.focus();
  }

  function skipEmail() {
    sessionStorage.setItem(EMAIL_KEY, "skip");
    setEmailChoice("skip");
    setError(null);
    inputRef.current?.focus();
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void sendMessage();
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void sendMessage();
    }
  }

  function planFromTool(text: string) {
    setDraft(text);
    setMode("outing");
    window.setTimeout(() => inputRef.current?.focus(), 0);
  }

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-background text-foreground">
      <header className="flex shrink-0 items-center gap-3 border-b border-white/8 py-3 pl-4 pr-3 sm:pl-6 sm:pr-4">
        <Wordmark className="h-8 w-8 shrink-0 text-accent" />
        <div className="min-w-0">
          <p className="truncate text-sm font-medium tracking-tight text-accent">WhatDaMove</p>
          <p className="truncate text-xs text-accent">Make it out the group chat</p>
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-3">
          <a
            href="https://forms.gle/FCEb924ogwk9KKMw7"
            target="_blank"
            rel="noreferrer"
            className="rounded-lg bg-accent px-2.5 py-1.5 text-xs font-medium text-on-accent sm:px-3 sm:text-sm"
          >
            Give feedback
          </a>
          <button
            type="button"
            onClick={resetSession}
            className="flex h-8 w-8 items-center justify-center rounded-md text-muted transition-colors hover:bg-white/6 hover:text-foreground"
            aria-label="Reset conversation"
            title="Reset"
          >
            <span className="text-lg leading-none" aria-hidden="true">
              ×
            </span>
          </button>
        </div>
      </header>

      <nav className="intent-nav" aria-label="Planning tools">
        {([
          ["outing", "Plan an outing"],
          ["events", "Find an event"],
          ["time", "Find a shared time"],
        ] as const).map(([value, label]) => (
          <button
            key={value}
            type="button"
            className={`intent-tab ${mode === value ? "active" : ""}`}
            aria-pressed={mode === value}
            onClick={() => setMode(value)}
          >
            {label}
          </button>
        ))}
      </nav>

      <main className={mode === "events" ? "tool-scroll" : "hidden"}>
        <EventFinder key={`events-${toolVersion}`} onPlan={planFromTool} />
      </main>
      <main className={mode === "time" ? "tool-scroll" : "hidden"}>
        <SharedTime key={`time-${toolVersion}`} onPlan={planFromTool} />
      </main>

      <div
        ref={listRef}
        className={`${mode === "outing" ? "flex" : "hidden"} mx-auto w-full max-w-2xl flex-1 flex-col gap-4 overflow-y-auto px-4 py-6 sm:px-6`}
        role="log"
        aria-live="polite"
        aria-label="Conversation"
      >
        {messages.map((message) => {
          const offerChoices =
            message.role === "assistant" &&
            Boolean(message.choices?.length) &&
            message.id === messages[messages.length - 1]?.id &&
            !sending &&
            !typing;
          return message.kind === "recommendation" ? (
            <Fragment key={message.id}>
            <article
              className={`w-full rounded-xl border bg-panel px-4 py-4 text-sm leading-6 ${move?.cardId === message.id ? "border-2 border-accent" : "border-accent/50"}`}
            >
              {message.bridge ? <p className="mb-3 text-foreground">{message.bridge}</p> : null}
              <h2 className="text-base font-medium text-accent">{message.name}</h2>
              {message.ageLine?.includes("to enter") ? (
                <p className="mt-2 text-sm font-medium">{message.ageLine}</p>
              ) : null}
              {message.description ? <p className="mt-2 whitespace-pre-wrap">{message.description}</p> : null}
              {message.features && message.features.length > 0 ? (
                <p className="mt-3">
                  <span className="text-muted">Features: </span>
                  {message.features.join(", ")}
                </p>
              ) : null}
              {message.address ? (
                <p className="mt-1">
                  <span className="text-muted">Address: </span>
                  {message.address}
                </p>
              ) : null}
              {message.ageLine && !message.ageLine.includes("to enter") ? (
                <p className="mt-3 text-[11px] text-muted">{message.ageLine}</p>
              ) : null}
              <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="min-h-11 rounded-xl bg-accent px-3 py-2 text-sm font-medium text-on-accent"
                    aria-pressed={move?.cardId === message.id}
                    onClick={() => {
                      if (!message.name) return;
                      const name = message.name;
                      const address = message.address;
                      const id = message.id;
                      setMove((current) => {
                        if (current?.cardId === id) return current;
                        return startMove(
                          { id, name, address },
                          messages.map((item) => ({ role: item.role, content: item.content, topic: item.topic })),
                        );
                      });
                    }}
                  >
                    Make It the Move
                  </button>
                  {message.menuHref || message.reservationHref || message.href ? (
                <>
                  {message.menuHref ? (
                    <a
                      href={message.menuHref}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-11 items-center rounded-xl bg-accent px-3 py-2 text-sm font-medium text-on-accent"
                    >
                      Menu
                    </a>
                  ) : null}
                  {message.href ? (
                    <a
                      href={message.href}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-11 items-center rounded-xl bg-accent px-3 py-2 text-sm font-medium text-on-accent"
                    >
                      Website
                    </a>
                  ) : null}
                  {message.reservationHref ? (
                    <a
                      href={message.reservationHref}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-11 items-center rounded-xl bg-accent px-3 py-2 text-sm font-medium text-on-accent"
                    >
                      Make a reservation
                    </a>
                  ) : null}
                </>
                  ) : null}
                </div>
            </article>
            {move?.cardId === message.id ? (
              <MovePlanCard
                draft={move}
                onChange={setMove}
                onFinalize={() => setMove((current) => (current ? { ...current, finalized: true } : current))}
                onEdit={() => setMove((current) => (current ? { ...current, finalized: false } : current))}
              />
            ) : null}
            </Fragment>
          ) : (
            <article
              key={message.id}
              className={
                message.role === "user"
                  ? "ml-8 self-end rounded-2xl bg-panel px-4 py-3 text-sm leading-6"
                  : "mr-8 self-start rounded-2xl border border-white/8 bg-panel/70 px-4 py-3 text-sm leading-6"
              }
            >
              <p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-muted">
                {message.role === "user" ? "You" : "WhatDaMove"}
              </p>
              <p className="whitespace-pre-wrap">{message.content}</p>
              {offerChoices ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  {message.choices?.map((choice) => (
                    <button
                      key={choice}
                      type="button"
                      onClick={() => void sendMessage(choice)}
                      className="rounded-lg border border-accent bg-panel px-2.5 py-1.5 text-xs font-medium text-foreground sm:text-sm"
                    >
                      {choice}
                    </button>
                  ))}
                </div>
              ) : null}
            </article>
          );
        })}
        {typing ? <TypingIndicator /> : null}
      </div>

      <form
        onSubmit={onSubmit}
        className={`${mode === "outing" ? "block" : "hidden"} shrink-0 border-t border-white/8 bg-background px-4 py-4 sm:px-6`}
      >
        <div className="mx-auto flex w-full max-w-2xl flex-col gap-2">
          {storageChoice ? null : (
            <div className="rounded-2xl border border-white/10 bg-panel px-4 py-3 text-sm leading-6">
              <p>
                This is a class project. OpenAI reads each message to write the reply. If you agree, this chat is
                saved so the class and instructor can review it. Raw chats are deleted 30 days after the final
                presentation. You can use the chat without saving it.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => chooseStorage("save")}
                  className="rounded-xl bg-accent px-3 py-2 text-sm font-medium text-on-accent"
                >
                  Save this chat
                </button>
                <button
                  type="button"
                  onClick={() => chooseStorage("skip")}
                  className="rounded-xl border border-white/15 px-3 py-2 text-sm text-foreground"
                >
                  Don’t save
                </button>
              </div>
            </div>
          )}
          {storageChoice === "save" && !emailChoice ? (
            <div className="rounded-2xl border border-white/10 bg-panel px-4 py-3 text-sm leading-6">
              <p>
                Add an email so the class can tell this pilot chat apart and contact you about the project. You can
                skip it. The email is deleted with the chat, 30 days after the final presentation.
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <label htmlFor="pilot-email" className="sr-only">
                  Email
                </label>
                <input
                  id="pilot-email"
                  type="email"
                  value={emailDraft}
                  onChange={(event) => setEmailDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      submitEmail();
                    }
                  }}
                  placeholder="you@email.com"
                  className="min-w-48 flex-1 rounded-xl border border-white/15 bg-transparent px-3 py-2 text-sm outline-none placeholder:text-muted"
                />
                <button
                  type="button"
                  onClick={submitEmail}
                  className="rounded-xl bg-accent px-3 py-2 text-sm font-medium text-on-accent"
                >
                  Save email
                </button>
                <button
                  type="button"
                  onClick={skipEmail}
                  className="rounded-xl border border-white/15 px-3 py-2 text-sm text-foreground"
                >
                  Skip
                </button>
              </div>
            </div>
          ) : null}
          {error ? (
            <p className="text-sm text-red-300" role="alert">
              {error}
            </p>
          ) : (
            <p className="text-xs text-muted">
              {storageChoice === "save"
                ? "This chat is saved for the class pilot. "
                : storageChoice === "skip"
                  ? "This chat is not saved. "
                  : ""}
              Press Enter to send, Shift+Enter for a new line.
            </p>
          )}
          <div className="flex items-end gap-2 rounded-2xl border border-white/10 bg-panel px-3 py-2 focus-within:border-accent/50">
            <label htmlFor="message" className="sr-only">
              Message
            </label>
            <textarea
              id="message"
              ref={inputRef}
              rows={1}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={onKeyDown}
              disabled={sending || typing}
              placeholder="What’s the move?"
              className="max-h-40 min-h-11 flex-1 resize-none bg-transparent py-2 text-sm leading-6 outline-none placeholder:text-muted disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={
                sending ||
                typing ||
                !draft.trim() ||
                !storageChoice ||
                (storageChoice === "save" && !emailChoice)
              }
              className="mb-1 rounded-xl bg-accent px-3 py-2 text-sm font-medium text-on-accent transition-opacity disabled:cursor-not-allowed disabled:opacity-40"
            >
              Send
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
