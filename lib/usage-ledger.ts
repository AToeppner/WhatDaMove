import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  CALL_RESERVE_USD,
  CACHED_INPUT_USD_PER_TOKEN,
  INPUT_USD_PER_TOKEN,
  MAX_REQUESTS_PER_MINUTE,
  MAX_REQUESTS_PER_SESSION,
  OUTPUT_USD_PER_TOKEN,
  SPEND_CUTOFF_USD,
} from "@/lib/chat-limits";

const LEDGER_PATH = path.join(process.cwd(), ".data", "usage-ledger.json");
const INFLIGHT_MS = 60_000;

export class ChatGuardError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code: string,
  ) {
    super(message);
  }
}

type SessionRecord = {
  createdAt: string;
  timestamps: number[];
  planningState?: unknown;
};

type Ledger = {
  spentUsd: number;
  reservedUsd: number;
  inflightSessionId: string | null;
  inflightSince: number | null;
  sessions: Record<string, SessionRecord>;
};

export type TokenUsage = {
  inputTokens: number;
  cachedTokens: number;
  outputTokens: number;
};

const emptyLedger = (): Ledger => ({
  spentUsd: 0,
  reservedUsd: 0,
  inflightSessionId: null,
  inflightSince: null,
  sessions: {},
});

let chain: Promise<unknown> = Promise.resolve();

function withLedger<T>(update: (ledger: Ledger) => T): Promise<T> {
  const run = chain.then(() => {
    const ledger = readLedger();
    const result = update(ledger);
    writeLedger(ledger);
    return result;
  });
  chain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function readLedger(): Ledger {
  try {
    const parsed = JSON.parse(readFileSync(LEDGER_PATH, "utf8")) as Ledger;
    if (
      typeof parsed.spentUsd !== "number" ||
      typeof parsed.reservedUsd !== "number" ||
      typeof parsed.sessions !== "object" ||
      parsed.sessions === null
    ) {
      throw new ChatGuardError(
        503,
        "Usage tracking can’t be read, so I didn’t send that. Your draft is still here.",
        "ledger_unreadable",
      );
    }
    return parsed;
  } catch (error) {
    if (error instanceof ChatGuardError) throw error;
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return emptyLedger();
    throw new ChatGuardError(
      503,
      "Usage tracking can’t be read, so I didn’t send that. Your draft is still here.",
      "ledger_unreadable",
    );
  }
}

function writeLedger(ledger: Ledger) {
  mkdirSync(path.dirname(LEDGER_PATH), { recursive: true });
  const temporary = `${LEDGER_PATH}.tmp`;
  writeFileSync(temporary, JSON.stringify(ledger));
  renameSync(temporary, LEDGER_PATH);
}

function clearExpiredInflight(ledger: Ledger, now: number) {
  if (
    ledger.inflightSince !== null &&
    now - ledger.inflightSince > INFLIGHT_MS
  ) {
    ledger.inflightSessionId = null;
    ledger.inflightSince = null;
    ledger.reservedUsd = Math.max(0, ledger.reservedUsd - CALL_RESERVE_USD);
    ledger.spentUsd += CALL_RESERVE_USD;
  }
}

export function estimateUsd(usage: TokenUsage) {
  const cached = Math.min(usage.cachedTokens, usage.inputTokens);
  const uncached = Math.max(0, usage.inputTokens - cached);
  return (
    uncached * INPUT_USD_PER_TOKEN +
    cached * CACHED_INPUT_USD_PER_TOKEN +
    usage.outputTokens * OUTPUT_USD_PER_TOKEN
  );
}

export function ensureSession(sessionId: string | undefined) {
  return withLedger((ledger) => {
    if (sessionId && ledger.sessions[sessionId]) return sessionId;
    const created = crypto.randomUUID();
    ledger.sessions[created] = { createdAt: new Date().toISOString(), timestamps: [] };
    return created;
  });
}

export function rememberPlan(sessionId: string, plan: unknown) {
  return withLedger((ledger) => {
    const session = ledger.sessions[sessionId];
    if (session) session.planningState = plan;
  });
}

export function reserveTurn(sessionId: string) {
  return withLedger((ledger) => {
    const now = Date.now();
    clearExpiredInflight(ledger, now);
    if (ledger.inflightSessionId) {
      throw new ChatGuardError(
        429,
        "Still working on the last message. Your draft is still here.",
        "in_flight",
      );
    }
    const session = ledger.sessions[sessionId];
    if (!session) {
      throw new ChatGuardError(
        400,
        "This chat session expired. Reset and try again. Your draft is still here.",
        "unknown_session",
      );
    }
    const recent = session.timestamps.filter((stamp) => now - stamp < 60_000);
    if (recent.length >= MAX_REQUESTS_PER_MINUTE) {
      throw new ChatGuardError(
        429,
        "Too many messages in a minute. Wait a moment and try again. Your draft is still here.",
        "rate_limit",
      );
    }
    if (session.timestamps.length >= MAX_REQUESTS_PER_SESSION) {
      throw new ChatGuardError(
        429,
        "This session has reached its message limit. Reset to start another. Your draft is still here.",
        "session_limit",
      );
    }
    if (ledger.spentUsd + ledger.reservedUsd + CALL_RESERVE_USD > SPEND_CUTOFF_USD) {
      throw new ChatGuardError(
        429,
        "The model budget for this pilot is used up, so I didn’t send that. Your draft is still here.",
        "budget",
      );
    }
    session.timestamps.push(now);
    ledger.reservedUsd += CALL_RESERVE_USD;
    ledger.inflightSessionId = sessionId;
    ledger.inflightSince = now;
  });
}

export function settleTurn(actualUsd: number | null) {
  return withLedger((ledger) => {
    ledger.reservedUsd = Math.max(0, ledger.reservedUsd - CALL_RESERVE_USD);
    ledger.spentUsd += actualUsd ?? CALL_RESERVE_USD;
    ledger.inflightSessionId = null;
    ledger.inflightSince = null;
    return ledger.spentUsd;
  });
}

export function releaseTurn(sessionId: string) {
  return withLedger((ledger) => {
    ledger.reservedUsd = Math.max(0, ledger.reservedUsd - CALL_RESERVE_USD);
    ledger.inflightSessionId = null;
    ledger.inflightSince = null;
    ledger.sessions[sessionId]?.timestamps.pop();
  });
}
