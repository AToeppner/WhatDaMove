# WhatDaMove — Project Brief

Tagline: Make it out the group chat.

## Purpose
WhatDaMove is a text-only conversational planning assistant that helps friends, families, and other groups coordinate availability and turn preferences into practical outings or weekend itineraries. Users describe what they want in their own words. The assistant asks relevant follow-up questions, presents three distinct plans when enough supported options exist, and helps revise and finalize a plan.

## Target users and value
- UGA students organizing outings in Athens, Georgia.
- Students planning dinners with visiting parents or family.
- Groups considering a weekend away with shared lodging.
The value is less time comparing schedules and researching choices, plus an easy-to-share plan with timing, costs, and next steps.

## User examples
1. “I want to take my friends out on Tuesday in Athens, GA, for a quick bite, nice drinks, and something fun.” Ask for missing essentials; compare Mexican dinner plus an activity, prioritizing verified Tuesday specials and trivia if available. This is a desired scenario, not evidence that a particular venue offers those deals.
2. “It is parents weekend. My parents are paying, so budget is flexible. We want nice Italian food, good drinks, and a wine list for my mom.” ZZ & Simone’s is a researched candidate, not an automatic answer regardless of constraints. Clarify exact date, party size, and dinner time; provide alternatives only when supported by data. Offer the official reservation link without claiming to book.
3. “Six friends want a two-night weekend in a nearby destination, with lodging and dinner within our total budget.” Clarify departure city, dates, distance limit, total versus per-person budget, room needs, and transportation. Produce a preliminary itinerary with explicitly unverified lodging costs if live pricing is unavailable.

## First-version scope
- Responsive website with free-form text chat and a public pilot link.
- One organizer enters group members’ availability using aliases.
- Athens outings supported by curated venue data.
- Schedule overlap calculated in code using dated intervals and time zones.
- Three grounded plan options, conversational revisions, and a final copyable group-chat message.
- Athens only for the first version. Overnight lodging and other destinations are deferred.
- Consent-based pilot logs, feedback, CSV export, and version labels.

## Later features
Shared group rooms, separate participant submissions, calendar integrations, live search, lodging inventory, maps routing, and actual reservation integrations. Do not implement these before the core pilot works.

## Acceptance criteria
The assistant remembers preferences, accepts corrections, asks only necessary questions, does not invent venue facts, and distinguishes a proposed plan from a confirmed booking. Hard constraints cannot be silently relaxed. If fewer than three feasible options exist, explain the gap and ask what may change.

## Assignment alignment
Source: MIST_5601_Chatbot_Project_Group_Fall_2026.docx, provided by the user.
- Phase 1: use case, persona with at least five justified cues/omissions, three core intents, error handling and repair, ethical pre-review, working text prototype.
- Phase 2: live deployment, cross-team test, at least 10 outside users and 50 logged messages, at least three conversational-quality measures and two business KPIs.
- Phase 3: at least three improvements tied to pilot evidence, same measures before/after, and a retest with at least five users.
The user confirmed on October 14, 2026 that coded implementation is permitted. Build in Cursor with code-level control.
Course-reading justifications and final report analysis must be supplied by the group; do not invent citations or claim pilot results before testing.

## Evaluation definitions
- Relevance, helpfulness, naturalness: post-session 1–5 ratings using identical questions in both rounds.
- Plan completion rate: sessions with explicit user acceptance of a final plan / eligible planning sessions. Define exclusions before collecting data.
- Turns to accepted plan: number of user messages through acceptance, reported for completed sessions alongside completion rate.
- Optional: constraint satisfaction and unsupported-fact rate from a human review rubric.

## Context for Cursor
Read CHATBOT_BEHAVIOR.md, TECH_REQUIREMENTS.md, VENUE_DATA.json, and BUILD_PLAN.md. This is a specification pack, not a finished app. Only the context files are complete. Resolve conflicts explicitly and build one stage at a time.

## Confirmed product decisions — October 14, 2026
One organizer controls the plan and enters everyone’s availability. Focus exclusively on Athens, GA. Use a polished dark interface inspired by the clarity of ChatGPT and Cursor, without copying branding. The user has GitHub account AToeppner and can create Vercel/Supabase accounts. A small curated venue index plus optional targeted live verification is the proposed data approach. Live search is not mandatory on every turn.

## Confirmed product decisions — October 14, 2026 (clarification round)
- Scope remains Athens-only; one organizer per session controls all information in and out. Other friends do not sign in.
- Opening copy: “Hi, I’m WhatDaMove, a chatbot specially designed to help your plans make it out of the group chat.”
- Branding: a simple original mark is allowed; function beats decoration.
- Chat UI: preserve unsent drafts after errors; show a Demo mode tag in Stage 1; reset is a small corner control similar to an X.
- Logging: prefer saving chats after consent. If the user declines storage, allow clearly labeled transient chat with no persistence. Never silently log.
- Retention: delete identifiable/raw chat records 30 days after the final presentation; keep anonymized aggregates.
- Admin: the project owner (this user) is the sole admin. Prefer one person using the bot at a time (single active organizer session). If another visitor arrives while a session is active, show a brief busy state rather than merging conversations.
- Access: public link preferred; do not require a pilot access code for v1 unless abuse appears.
- Spend: $5 OpenAI credits now; may expand to $10 if exhausted. Prefer the lighter model. Treat search as the expensive path and keep it off until after grounded recommendations.
- Model preference: `gpt-6-luna` (OpenAI). Standard API rates as of 2026-10-14 docs: $0.10 / 1M input, $0.50 / 1M output; cached input $0.01 / 1M. Confirm rates again at Stage 2 and store `OPENAI_MODEL` in env, not code. Tool/search fees are separate and must stay capped.
- Search (after Stage 4): `MAX_SEARCH_CALLS_PER_SESSION=3`, `MAX_SEARCH_CALLS_TOTAL=50`.
- Venues: organizer may add a larger Athens JSON later; do not block Stage 1 on coverage.
