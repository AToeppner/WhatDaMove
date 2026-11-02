import { dateIsSpecific, type PlanningState } from "@/lib/planning-state";
import { isPreference, replyMatchesPreference } from "@/lib/question-bank";
import type { AskFor } from "@/lib/readiness";

export const BLOCKED_REPLY =
  /\bbook(?:ing|ed|s)?\b|\breserv|\bcall ahead\b|\bcall for\b|\blive availability\b|\bcheck (?:if|whether).{0,40}\b(?:available|availability|space)\b/i;

export function acceptQuestion(reply: string, state: PlanningState, askFor?: AskFor) {
  const text = reply.trim();
  if (!text || text.length > 500) return false;
  if (BLOCKED_REPLY.test(text)) return false;
  if ((text.match(/\?/g) ?? []).length !== 1) return false;
  if (state.partySize !== null && /how many|party size|size of (?:the |your )?group|how big is (?:the |your )?(?:group|party)|how many (?:of you|friends|people)/i.test(text)) return false;
  if (state.dateText && dateIsSpecific(state) && /what (?:day|night|date)|which (?:day|night)|when (?:are|do|should|would)|what night/i.test(text)) return false;
  if (askFor !== "availability" && state.timeText && /what time/i.test(text)) return false;
  if (state.minimumAge && /21\+? or older|everyone(?: is)? 21|over 21|under 21/i.test(text)) return false;
  if (state.cuisine && /what (?:kind of |type of )?food|which cuisine|what cuisine/i.test(text)) return false;
  if (askFor && isPreference(askFor) && !replyMatchesPreference(askFor, text)) return false;
  return true;
}

export function acceptLead(lead: string) {
  const text = lead.trim();
  if (!text || text.length > 400) return false;
  if (BLOCKED_REPLY.test(text) || text.includes("?")) return false;
  return true;
}
