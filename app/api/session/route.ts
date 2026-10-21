import { NextResponse } from "next/server";
import { ensureSession } from "@/lib/usage-ledger";

const COOKIE = "wdm_session";

export async function POST() {
  const sessionId = await ensureSession(undefined);
  const response = NextResponse.json({ ok: true });
  response.cookies.set(COOKIE, sessionId, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 7,
  });
  return response;
}
