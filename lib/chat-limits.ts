export const OPENING_MESSAGE =
  "Hi, I’m WhatDaMove, a chatbot specially designed to help your plans make it out of the group chat.";

export const INVITE_MESSAGE =
  "I help plan outings in Athens, GA. Tell me the day, who’s going, and whether you want dinner, drinks, or something else.";

export const MAX_MESSAGE_CHARS = 2000;
export const MAX_HISTORY_MESSAGES = 16;
export const MAX_OUTPUT_TOKENS = 800;
export const MAX_REQUESTS_PER_SESSION = 30;
export const MAX_REQUESTS_PER_MINUTE = 5;
export const SPEND_CUTOFF_USD = 4;
export const CALL_RESERVE_USD = 0.01;

/** Standard gpt-6-luna rates recorded 2026-10-14. Non-cached input uses the cache-write rate so the local cap overestimates. */
export const INPUT_USD_PER_TOKEN = 0.125 / 1_000_000;
export const CACHED_INPUT_USD_PER_TOKEN = 0.01 / 1_000_000;
export const OUTPUT_USD_PER_TOKEN = 0.5 / 1_000_000;
