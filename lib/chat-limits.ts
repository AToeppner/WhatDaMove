export const OPENING_MESSAGE =
  "Welcome to WhatDaMove! I’m your personalized AI chatbot, here to help turn the plans in your group chat into reality.";

export const INVITE_MESSAGE =
  "How can I help today—are you looking for drinks, food, maybe both, or something else?";

export const MAX_MESSAGE_CHARS = 2000;
export const MAX_HISTORY_MESSAGES = 16;
export const MAX_OUTPUT_TOKENS = 800;
export const MAX_REQUESTS_PER_SESSION = 30;
export const MAX_REQUESTS_PER_MINUTE = 5;
export const SPEND_CUTOFF_USD = 4;
export const CALL_RESERVE_USD = 0.05;
export const CHAT_MODEL = "gpt-6.1-terra";

/** Standard gpt-6.1-terra rates recorded 2026-11-11. Non-cached input uses the 30-minute cache-write rate so the local cap overestimates. */
export const INPUT_USD_PER_TOKEN = 1.25 / 1_000_000;
export const CACHED_INPUT_USD_PER_TOKEN = 0.05 / 1_000_000;
export const OUTPUT_USD_PER_TOKEN = 5 / 1_000_000;
