# WhatDaMove

Make it out the group chat. Text-only Athens, GA outing planner.

Stage 2 sends each message to a local server route. The server calls `gpt-6-luna` with `OPENAI_API_KEY` from `.env.local`. The browser never receives the key. Demo replies are no longer used.

## Run locally

```bash
npm install
```

Copy `.env.example` to `.env.local` if needed, set `OPENAI_API_KEY`, then:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Verify Stage 2

- Send a normal sentence. The reply comes from the model, and the Demo tag is gone.
- A failed or oversized send leaves the draft in the box.
- The page source and client scripts do not contain the API key.
- Local usage is recorded in `.data/usage-ledger.json`, which is not committed.

## Spec

See `PROJECT_BRIEF.md`, `CHATBOT_BEHAVIOR.md`, `TECH_REQUIREMENTS.md`, `BUILD_PLAN.md`, and `VENUE_DATA.json`.
