type SavedTurn = {
  sessionId: string;
  turnIndex: number;
  userText: string;
  assistantTexts: string[];
  model: string | null;
  estimatedCost: number | null;
  inputTokens: number | null;
  outputTokens: number | null;
};

export async function saveChatTurn(turn: SavedTurn) {
  const url = (process.env.SUPABASE_URL || process.env.supabase_url)?.replace(/\/$/, "");
  const key = process.env.SUPABASE_SECRET_KEY || process.env.supabase_secret_key;
  if (!url || !key) {
    console.error(JSON.stringify({ event: "chat_log_skipped", reason: "missing_env" }));
    return;
  }

  const assistantTexts = turn.assistantTexts.map((text) => text.trim()).filter(Boolean);
  const userText = turn.userText.trim();
  if (!userText || assistantTexts.length === 0) return;

  const rows = [
    {
      session_id: turn.sessionId,
      role: "user",
      content: userText,
      turn_index: turn.turnIndex,
      model: null,
      estimated_cost: null,
      input_tokens: null,
      output_tokens: null,
    },
    ...assistantTexts.map((content) => ({
      session_id: turn.sessionId,
      role: "assistant",
      content,
      turn_index: turn.turnIndex,
      model: turn.model,
      estimated_cost: turn.estimatedCost,
      input_tokens: turn.inputTokens,
      output_tokens: turn.outputTokens,
    })),
  ];

  try {
    const response = await fetch(`${url}/rest/v1/messages`, {
      method: "POST",
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      body: JSON.stringify(rows),
    });
    if (!response.ok) {
      console.error(JSON.stringify({ event: "chat_log_failed", status: response.status }));
    }
  } catch {
    console.error(JSON.stringify({ event: "chat_log_failed", status: 0 }));
  }
}

export function cleanPilotEmail(value: unknown) {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  if (!email || email.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return email;
}

export async function saveSessionEmail(sessionId: string, email: string) {
  const url = (process.env.SUPABASE_URL || process.env.supabase_url)?.replace(/\/$/, "");
  const key = process.env.SUPABASE_SECRET_KEY || process.env.supabase_secret_key;
  if (!url || !key) return;

  try {
    const response = await fetch(`${url}/rest/v1/sessions?on_conflict=session_id`, {
      method: "POST",
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates,return=minimal",
      },
      body: JSON.stringify({ session_id: sessionId, email }),
    });
    if (!response.ok) {
      console.error(JSON.stringify({ event: "email_log_failed", status: response.status }));
    }
  } catch {
    console.error(JSON.stringify({ event: "email_log_failed", status: 0 }));
  }
}
