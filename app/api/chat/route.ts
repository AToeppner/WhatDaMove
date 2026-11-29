import { NextResponse } from "next/server";
import { CHAT_MODEL, MAX_HISTORY_MESSAGES, MAX_MESSAGE_CHARS } from "@/lib/chat-limits";
import { cleanPilotEmail, saveChatTurn, saveSessionEmail } from "@/lib/chat-log";
import { recommendationTranscript } from "@/lib/recommendations";
import { costOf, createPlannerReply, type ChatTurn } from "@/lib/planner";
import { decideTurn } from "@/lib/readiness";
import {
  ChatGuardError,
  ensureSession,
  releaseTurn,
  rememberPlan,
  reserveTurn,
  settleTurn,
} from "@/lib/usage-ledger";

const COOKIE = "wdm_session";

function jsonError(status: number, error: string) {
  return NextResponse.json({ error }, { status });
}

function parseMessages(body: unknown): ChatTurn[] {
  if (!body || typeof body !== "object" || !("messages" in body)) {
    throw new ChatGuardError(400, "Send a text message. Your draft is still here.", "invalid_body");
  }
  const messages = (body as { messages: unknown }).messages;
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > MAX_HISTORY_MESSAGES) {
    throw new ChatGuardError(
      400,
      "Send one message at a time. Your draft is still here.",
      "invalid_history",
    );
  }
  const turns: ChatTurn[] = messages.map((entry) => {
    if (!entry || typeof entry !== "object") {
      throw new ChatGuardError(400, "Send a text message. Your draft is still here.", "invalid_message");
    }
    const role = (entry as { role?: unknown }).role;
    const content = (entry as { content?: unknown }).content;
    if ((role !== "user" && role !== "assistant") || typeof content !== "string") {
      throw new ChatGuardError(400, "Send a text message. Your draft is still here.", "invalid_message");
    }
    const text = content.trim();
    if (!text || text.length > MAX_MESSAGE_CHARS) {
      throw new ChatGuardError(
        400,
        `Keep it under ${MAX_MESSAGE_CHARS} characters. Your draft is still here.`,
        "message_length",
      );
    }
    const topic = (entry as { topic?: unknown }).topic;
    return typeof topic === "string" && topic.length > 0 && topic.length <= 40 ? { role, content: text, topic } : { role, content: text };
  });
  if (turns[turns.length - 1]?.role !== "user") {
    throw new ChatGuardError(400, "Send a text message. Your draft is still here.", "missing_user");
  }
  return turns;
}

export async function POST(request: Request) {
  if (process.env.VERCEL) {
    return jsonError(
      503,
      "Live replies stay on this computer until the pilot controls are in place. Your draft is still here.",
    );
  }

  if (!process.env.OPENAI_API_KEY) {
    return jsonError(503, "The planner isn’t connected yet. Your draft is still here.");
  }

  let reserved = false;
  let sessionId: string | undefined;
  try {
    const cookie = request.headers.get("cookie")?.match(/(?:^|;\s*)wdm_session=([^;]+)/)?.[1];
    sessionId = await ensureSession(cookie);
    const body = await request.json();
    const messages = parseMessages(body);
    const saveChat = Boolean(body && typeof body === "object" && (body as { saveChat?: unknown }).saveChat === true);
    const email = saveChat ? cleanPilotEmail((body as { email?: unknown }).email) : null;
    const decision = decideTurn(messages);
    await rememberPlan(sessionId, decision.state);
    console.info(JSON.stringify({ event: "planning_state", state: decision.state }));
    await reserveTurn(sessionId);
    reserved = true;
    const result = await createPlannerReply(messages);
    const spent =
      result.model === (process.env.OPENAI_MODEL || CHAT_MODEL) ? await settleTurn(costOf(result.usage)) : await releaseUnbilled(sessionId);
    console.info(
      JSON.stringify({
        event: "chat_turn",
        model: result.model,
        inputTokens: result.usage?.inputTokens ?? null,
        outputTokens: result.usage?.outputTokens ?? null,
        spentUsd: Number(spent.toFixed(6)),
      }),
    );
    const responseBody = result.reply
      ? {
          reply: result.reply,
          ...(result.topic ? { topic: result.topic } : {}),
          ...(result.choices.length > 0 ? { choices: result.choices } : {}),
        }
      : {
          lead: result.lead,
          recommendations: result.recommendations.map((card) => ({
            ...card,
            content: recommendationTranscript(card),
          })),
        };
    if (saveChat) {
      const assistantTexts = result.reply
        ? [result.reply]
        : [result.lead, ...result.recommendations.map((card) => recommendationTranscript(card))].filter(
            (text): text is string => Boolean(text && text.trim()),
          );
      await saveChatTurn({
        sessionId,
        turnIndex: messages.filter((message) => message.role === "user").length,
        userText: messages[messages.length - 1]?.content ?? "",
        assistantTexts,
        model: result.model,
        estimatedCost: result.model === (process.env.OPENAI_MODEL || CHAT_MODEL) ? spent : null,
        inputTokens: result.usage?.inputTokens ?? null,
        outputTokens: result.usage?.outputTokens ?? null,
      });
      if (email) await saveSessionEmail(sessionId, email);
    }
    return withSession(NextResponse.json(responseBody), sessionId);
  } catch (error) {
    if (reserved && sessionId) {
      const status = error instanceof ChatGuardError ? error.status : 0;
      if (status >= 500 || status === 0) await settleTurn(null);
      else await releaseTurn(sessionId);
    }
    if (error instanceof ChatGuardError) {
      return sessionId
        ? withSession(jsonError(error.status, error.message), sessionId)
        : jsonError(error.status, error.message);
    }
    const code =
      error instanceof Error && error.message === "MISSING_KEY"
        ? "missing_key"
        : error instanceof Error && "status" in error
          ? `openai_${String((error as { status?: unknown }).status ?? "error")}`
          : "openai_error";
    console.error(JSON.stringify({ event: "chat_error", code }));
    const response =
      code === "missing_key"
        ? jsonError(503, "The planner isn’t connected yet. Your draft is still here.")
        : jsonError(502, "Couldn’t send that. Your draft is still here—try again.");
    return sessionId ? withSession(response, sessionId) : response;
  }
}

async function releaseUnbilled(sessionId: string) {
  await releaseTurn(sessionId);
  return 0;
}

function withSession(response: NextResponse, sessionId: string) {
  response.cookies.set(COOKIE, sessionId, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 7,
  });
  return response;
}
