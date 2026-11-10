# WhatDaMove — Build Plan

## Working instructions for Cursor
Read all five context files first. Summarize conflicts before building. Implement only the requested stage, explain changed files, and give exact run/verification steps. Preserve earlier requirements. Do not add paid services, invent venue facts, or mark an unchecked stage complete. Update this checklist only after implementation and verification. Stages 1 through 3 are implemented and verified locally. Later stages are unbuilt.

Starter prompt:
“Read PROJECT_BRIEF.md, CHATBOT_BEHAVIOR.md, TECH_REQUIREMENTS.md, VENUE_DATA.json, and BUILD_PLAN.md. Summarize the scope and unresolved decisions. Implement stage 1 only. Tell me how to run and verify it locally. Do not call paid APIs yet.”

## Stage 0 — Confirm decisions
- [x] User confirmed coded implementation is allowed.
- [x] Preferred model is `gpt-6-luna`. Rates recorded from OpenAI docs on 2026-10-14: $0.10/1M input, $0.50/1M output, $0.01/1M cached input (standard). Re-check at Stage 2 before billing. Search/tool fees are separate; keep search off until after grounded recommendations.
- [x] Consent, retention, and admin: prefer saved chats after consent; transient no-storage if declined; 30-day deletion after final presentation; sole admin is the project owner; public link; prefer one active organizer session at a time.
- [x] User confirmed Athens-only scope and one organizer per group.

## Stage 1 — Chat interface with demo responses
- [x] Initialize Next.js/TypeScript/Tailwind, git, and a simple README.
- [x] Build polished dark-mode responsive text-only chat, sending status, reset, and accessible composer.
- [x] Use deterministic demo responses; label demo mode clearly.
- [x] Verify typing, sending, scrolling, keyboard use, errors, and mobile layout.
Done when the local app runs and no paid API is needed. Verified locally on 2026-10-14 at http://localhost:3000.

## Stage 2 — Server-side OpenAI connection
- [x] Add server endpoint, official SDK, environment validation, and placeholder .env.example.
- [x] Validate input, keep key private, cap output, and handle API errors.
- [x] Add minimal local usage tracking; do not deploy publicly without stage 6 controls.
- [x] Verify a real free-form conversation and inspect browser for secret leakage.
Done when the model replies through the server and failures preserve user drafts. Verified locally on 2026-10-15. One test turn used `gpt-6-luna` and the local ledger recorded about $0.00013.

## Stage 3 — Persistent planning state
- [x] Define validated planning-state schema with nullable unknowns.
- [x] Extract supplied information, ask focused follow-ups, and support corrections.
- [x] Calculate dated availability intersections and budget arithmetic in code.
- [x] Preserve state across turns; reset must start an isolated session.
- [x] Test conflicting schedules, ambiguous dates, per-person/group budgets, and changed group size.
Done when the bot remembers constraints without repeatedly requesting known answers. Verified locally on 2026-10-15. Follow-up questions restate the known plan, and those question turns are not billed.

## Stage 4 — Grounded recommendations
- [ ] Load and validate VENUE_DATA.json; enforce field-level verification.
- [ ] Expand the small seed dataset for pilot coverage, including Mexican venues and activities.
- [ ] Select relevant candidates and check feasibility before model ranking.
- [ ] Return three distinct options only when supported; handle fewer honestly.
- [ ] Include sources, unknown costs, verification steps, and proposed timing.
Done when no fabricated deals, hours, prices, or activities appear in reviewed scenarios.

## Stage 5 — Revisions and final plan
- [x] After a place is recommended once, leave it out of every later set, including when the organizer asks for more options.
- [ ] Support “cheaper,” “earlier,” “no alcohol,” and “someone has an allergy.”
- [ ] Revalidate all constraints after changes.
- [ ] Save plan versions and explicit user acceptance.
- [ ] Produce copyable group-chat message and reservation-link handoffs.
- [x] Render each recommendation as its own card, distinct from chat bubbles and from the other options, instead of one text block.
Done when selected plans can be revised and shared without claiming bookings.

## Stage 6 — Pilot storage and access controls
- [ ] Configure Supabase schema/migrations, RLS, session cookies, and admin protection.
- [ ] Add consent, logs, prompt/bot version labels, feedback, and protected CSV export.
- [ ] Implement persistent rate limits, request deduplication, cost reservations, and cutoff.
- [ ] Check isolation between sessions, consent refusal, deletion, simultaneous requests, and budget exhaustion.
Done when logging and spending controls work on the hosted architecture.

## Stage 7 — Deploy and pilot
- [ ] Connect repository and hosting; configure production secrets.
- [ ] Run build/type checks and test the public URL on mobile and desktop.
- [ ] Run cross-team tricky-scenario test and document findings.
- [ ] Recruit at least 10 users outside the group and log at least 50 messages.
- [ ] Collect relevance/helpfulness/naturalness ratings and the two defined KPIs.
Done when pilot evidence is exportable and the bot remains live.

## Stage 8 — Evidence-based improvements
- [ ] Identify at least three concrete issues from pilot evidence.
- [ ] Record finding, change, bot/prompt version, and expected effect for each.
- [ ] Retest with at least five users using the same metrics.
- [ ] Compare results honestly, including limitations and unresolved failures.
Done when the report can trace every improvement to evidence.

## Noted November 4, 2026 — do not repeat a shown place

Once a place has been recommended, leave it out of every later recommendation. A request for more options, a dislike, and a narrower follow-up all count. The recommendation prompt lists those places and the candidate list omits them. If fewer new places fit, show only those and say the list is short. Do not invent a replacement. If every place that fits was already shown, say so and do not repeat a card.

## Next steps — decided October 28, 2026

Plan B below is not built. Plan A is on the cards. Do not ask whether the group is 21+. A menu or reservation link is shown only when that URL is already in the venue record. If it is missing, the card does not mention it. Do not invent a URL, and do not tell the organizer a table was booked.

### Plan A — card links and age lines

- A place whose kind is `bar`, `adult_entertainment_bar`, or `brewery` shows “Must be 21+ to enter.”
- Every other place, including a `live_music_venue`, shows a smaller “Must be 21+ to drink.”
- Show the menu link when the record has a menu URL. Show the reservation link when the record has a reservation URL. Say nothing about either one when the URL is missing.
- If the organizer says someone in the group is under 21, leave bars, breweries, and adult-entertainment bars out of that plan. Do not ask the age question in order to decide this.
- The model still does not claim a reservation, a booking, or live availability. A reservation link is a handoff on the card.

### Plan B — after Plan A

- Visit Athens category fetch, one allowed category per outing, still with no open web search. Do not require a 21+ answer before the fetch, including beer and spirits. Reuse the result when the date and theme stay the same. The Plan A age lines still appear on the cards.
- Availability from the organizer only. Friends do not sign in and do not connect their own calendars. The organizer pastes each person’s windows or uploads each person’s calendar file. The bot finds the overlap and selects the start of that window itself. In the example, Tuesday–Thursday 6pm–midnight, Wednesday–Saturday 6pm–10pm, and Thursday–Sunday 8pm–midnight overlap on Thursday 8–10pm, so the bot selects Thursday at 8pm. An evening range written to 12pm means midnight.
- After two places are already accepted, show the walk time between them, plus an Uber link and a Lyft link with those two stops filled in. The organizer orders the ride in that app. WhatDaMove does not collect an Uber or Lyft login, payment card, or other account details, and the link is not a booked ride. Do this after the plan exists, not while the bot is still asking questions. The venue records have addresses and no coordinates today, and the preset links need coordinates, so those have to be added before the links can be filled in.

## Deferred stage — Weekend-stay extension (outside first-version scope)
- [ ] Add room/bed needs, check-in/out, transport, and full-trip budget accounting.
- [ ] Add researched lodging records for one chosen destination.
- [ ] Label preliminary rates and unavailable live inventory clearly.
- [ ] Test group lodging capacity, nights, cost splitting, and travel buffers.
Done when a preliminary stay plan is useful without implying confirmed housing.

## Stretch goals
- [ ] Shared planning rooms and participant-specific access.
- [ ] Uber and Lyft preset links for two accepted places. The organizer orders the ride. See the October 28 next steps.
- [ ] Reservation APIs after checking service access; user confirmation before any transaction.

## Core scenario checklist
Tuesday Mexican outing with unverified trivia; parents’ Italian dinner; no shared availability; flexible budget with missing amount; severe allergy; all-under-21 group; requested unsupported city; fewer than three fits; changed budget after selection; API failure; multi-session privacy; lodging request with no lodging inventory. Use fictional fixture records for automated feasibility tests and label fixtures; never expose them as real venues.

## Targeted search milestone — after grounded recommendations, before public pilot
- [ ] Create a modest stable venue index; avoid requiring exhaustive manual menus/deals.
- [ ] Add one Visit Athens category fetch per outing for festivals, concerts, and guides. The allowed category URLs are listed in TECH_REQUIREMENTS.md. Do not enable open web search. Do not require a 21+ answer before the fetch. This is Plan B in the October 28 next steps.
- [ ] Cache evidence with retrieval time and event dates; show clickable sources.
- [ ] Implement per-session/global search limits and tool-cost accounting before activation.
- [ ] Test stale festival pages, unsupported deals, absent sources, cache hits, and exhausted budget.
- [ ] Verify Vercel/Supabase accounts are ready and repository access is configured for AToeppner.
