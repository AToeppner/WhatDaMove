# WhatDaMove — Technical Requirements

## Proposed stack
Cursor for development; Next.js App Router with TypeScript for UI and server routes; Tailwind CSS for styling; official OpenAI JavaScript SDK for model calls; Supabase Postgres for pilot storage; GitHub for version history; Vercel for hosting. Verify current plan terms and limits before deployment. The user confirmed coded implementation is allowed.
Keep dependencies minimal. No vector database, multi-agent orchestration, fine-tuning, or calendar/booking APIs in the first version.

## Model and configuration
Preferred model: `gpt-6-luna`. Set OPENAI_MODEL in server configuration rather than hard-coding a model. Re-check official OpenAI documentation and the account’s access at Stage 2. Recorded standard rates on 2026-10-14: $0.10 per 1M input tokens, $0.50 per 1M output tokens, $0.01 per 1M cached input. Search/tool calls have separate fees and are the main cost risk. Use the Responses API and validated structured output for the assistant reply, updated planning state, and plan records when supported by the chosen model. Structured output validates shape, not factual accuracy.
One model call per normal turn where practical. Send compact state, a bounded recent conversation, and only relevant venue records. Do not send the full venue file on every turn. Keep reasoning and output limits compatible with the chosen model; measure actual token usage.

## Data flow
Browser submits validated text and a signed session identifier to the server. The server loads authoritative session state, checks consent/access/rate/spend limits, selects candidate records, calls OpenAI, validates output and constraints, saves consented records, and returns reply/state/plans. Never trust client-provided costs, token counts, participant identity, or prior planning state as authoritative.
Calculate schedule intersections and costs in code. Use exact dated intervals and IANA timezones; handle overnight intervals and daylight saving transitions. Enforce hard constraints before displaying results. Null values remain unknown. LLM ranking may help compare soft preferences but cannot override constraints.

## Secrets and access
Server-only secrets: OPENAI_API_KEY, Supabase privileged key, SESSION_SIGNING_SECRET, and optional PILOT_ACCESS_CODE (deferred; v1 is a public link). Never use NEXT_PUBLIC_ for secrets. Store secrets in .env.local and hosting environment settings, not source files or logs. Supply .env.example with placeholders; ignore .env.local in git.
Issue an HttpOnly signed session cookie so each organizer session is isolated. Do not use a shared public URL as the sole identity for private sessions. Prefer one active organizer session at a time; if another visitor arrives, return a busy state instead of mixing chats. Restrict Supabase tables with RLS; anonymous visitors cannot enumerate logs, feedback, or other sessions. Use privileged database access only on trusted server routes. Keep exports behind separate administrator authentication for the project owner.

## Budget controls
Initial total OpenAI budget: $5 (may expand to $10 only if credits run out). Reserve at least $1 for final testing. Configure an application cutoff around $4, after entering the current `gpt-6-luna` rates and accounting for all billable token categories/tools. Provider budget alerts alone are not a guaranteed hard cap.
Initial adjustable defaults: 2,000 characters per user message, 30 model requests per session, 5 requests per minute per session, 1 in-flight request per session, and a server-wide limit of one active organizer session. Store enforcement counters persistently; serverless process memory is insufficient. Add a conservative atomic cost reservation before dispatch and reconcile actual usage afterward. Stop new requests if usage is unknown or the allowance is exhausted. Test concurrent requests. Limit retries and use idempotency to avoid duplicate turns/logs. Live search is optional and must be explicitly configured with separate persistent call and spend caps. Booking tools remain deferred.

## Database tables
- sessions: id, consent_at, created_at, bot_version, prompt_version, planning_state, status, accepted_plan_id, accepted_at.
- messages: id, session_id, role, content, created_at, turn_index, bot_version, prompt_version, request_id, model, token usage, estimated_cost, latency_ms, error_code.
- plans: id, session_id, version, structured itinerary, constraints, source venue IDs, accepted_at.
- feedback: session_id, round (baseline/retest), relevance/helpfulness/naturalness scores 1–5, comments, created_at.
- usage_ledger and rate_limits: persistent request reservations, actual costs, counters, and timestamps.
Avoid storing secrets or raw IP addresses in conversation records. Decide whether short-lived hashed network identifiers are necessary for abuse control and disclose them if used.

## Consent, retention, exports
Before retaining text, explain AI processing, class-pilot logging, access by the group/instructor, and retention. Default path is consented saved chats. Declining storage allows a clearly described transient mode with no persistence; never silently log.
Confirmed retention: delete identifiable/raw chat records 30 days after the final presentation, retaining anonymized aggregate results. Implement session deletion and record the actual policy. Protect CSV export, escape spreadsheet formula-leading characters, and remove identifiers beyond anonymous session labels from report exports.

## Venue schema and readiness
VENUE_DATA.json contains a small starter set, not complete production coverage. Each record has sources and field-level verification. Only verified fields may be stated as facts. Null prices/hours/capacity cannot satisfy hard constraints. Unknown fields can be offered conditionally, with an explicit confirmation step. Entries requiring verification are excluded from grounded recommendations until checked. At least 20–30 researched records across food/activity types are a suggested pilot target, not an assignment requirement. Lodging needs its own verified records and dated availability before booking claims.

## User interface
Mobile-friendly chat, text composer, visible sending status, accessible labels and keyboard use, readable plan output, copy-plan control, a small corner reset control similar to an X, a Demo mode tag while Stage 1 demo replies are in use, and a short feedback survey later. No mandatory option menus in the planning conversation. Preserve drafts after errors. Do not display backend implementation details in user-facing flows. Recommendation cards are visually distinct from chat bubbles and from each other; do not render a set of plans as one text block.

## Deployment and checks
Deploy from a git repository after local build/type checks. Configure production secrets and database migrations, then test the actual public URL on a phone and desktop. Verify no secrets in browser bundles, access isolation, persisted state, consent, rate/cost limits, grounded outputs, and feedback/export. Keep the app available during the pilot and retest; check free-tier inactivity behavior.

## Updated data architecture
Use a hybrid Athens-only approach: a modest curated venue index for stable identity/category/location/source URLs, plus server-side targeted web search for date-sensitive information. Collect preferences before searching. Reuse retrieved evidence for revisions that do not change the relevant date or requirements. Cache only public source facts, never private conversation details. Store source URL, supported field, retrieved_at, valid date range, and confidence/verification state.
Start with a configurable 24-hour cache for menu/event facts; this is a freshness policy, not a guarantee. Availability is always unconfirmed without a booking integration. Recurring deals require a current official source. Historical festival pages must not be treated as the upcoming edition. Prefer official venue and organizer pages and the Athens tourism site. Search results can be incomplete; retain fallback records and graceful unknowns.

Confirmed event sources, October 15, 2026: do not give the model an open web search. When a plan needs a date-specific festival, concert, or local guide, the server fetches one Visit Athens blog category that matches the plan, then reuses that result if the date and theme stay the same. October 28, 2026: this fetch is Plan B, and it does not wait on a 21+ answer, including for beer and spirits. The age lines on the cards are the warning. The allowed pages are:

- Blog home: https://www.visitathensga.com/blog/
- Beer and spirits: https://www.visitathensga.com/blog/category/beer-%26-spirits/57cecc564dcd753bc54815d9/
- Family fun: https://www.visitathensga.com/blog/category/family-fun/55fc932035877e2bc30a2472/
- Festivals and events: https://www.visitathensga.com/blog/category/festivals-%26-events/57d749332253ae2556378b0f/
- Food: https://www.visitathensga.com/blog/category/food/58e7a36244143a4947fae6a9/
- Guides and experiences: https://www.visitathensga.com/blog/category/guides-%26-experiences/580f6e0051bd9b775fde9287/
- Arts and culture: https://www.visitathensga.com/blog/category/arts-%26-culture/55fc932035877e2bc30a2466/
Use a currently compatible Responses API model with web_search, verifying model/tool support before implementation. Preserve clickable citations. Configure MAX_SEARCH_CALLS_PER_SESSION=3 and MAX_SEARCH_CALLS_TOTAL=50 initially; count actual billable tool calls, not merely model requests. Model/tool orchestration may perform multiple calls per request. Enforce server-side counters and conservative reservations; stop tool-enabled requests if the remaining allowance cannot cover them. Search has its own tool fee plus token charges. Do not promise that $5 covers an unrestricted search pilot.

## Confirmed UI and account setup
Dark by default: near-black background, subtle charcoal panels, high-contrast text, restrained accent color, centered chat, generous spacing, clean typography, and responsive layouts. Use original WhatDaMove branding with a simple mark; functionality first. Public deployment link preferred. GitHub username supplied by user: AToeppner. User will create Vercel and Supabase accounts; do not create accounts or repositories on their behalf without a separate request.
