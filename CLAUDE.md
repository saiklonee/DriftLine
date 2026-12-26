# Driftline

An AI project workspace that finds delays in team chat and shows which tasks
will slip, by how much, and why.

Read before working:
- `docs/BRIEF.md`: the full brief for all 8 stages (the app is now called Driftline)
- `docs/STAGE-1.md` to `docs/STAGE-8.md`: the finished stages, with the rules they set.
  `docs/STAGE-1.md` has the isolation rules, `docs/STAGE-5.md` what the AI may do
- `docs/MCP.md`: how Claude connects, and the rules for it

## Current stage
All 8 stages are built. The end of each stage document says what is still open. New features
start with a short plan, and only after my OK.
Build the screens for a feature in the same step as the feature.

## Where things run
- Development: Claude Code in the browser, or a laptop with Docker Desktop.
  In a cloud session, use the Postgres that is already installed there.
- Live app: Vercel, configured in `vercel.json`. Live database: Neon.
- `npm run check` runs lint, type checks, tests and the build. It needs Postgres running.
- `npm run ai:measure` sends 100 made-up messages to the real AI and counts the mistakes. Run it
  after a change to the instructions in `api/src/ai/`. It needs `AI_API_KEY`.
- `npm run load:measure` measures the speed with 100,000 items, on its own database.
- `npm run test:e2e` runs the browser test. Playwright stays on the exact version whose
  browser is installed in the cloud sessions.
- `npm run db:migrate` updates the database. `npm run db:prove` checks the isolation rules.
- The GitHub workflow "Update live database" does both on the live database.
- TypeScript stays on version 6 until typescript-eslint supports version 7.

## How to work
- Do one build step from the plan of the current stage at a time, then stop and wait for my OK.
- Before each step, tell me in simple words what you will build and why.
- After each step, tell me what works, what does not, and how I can check it myself.
- This is my portfolio project and I must be able to explain every line in an
  interview. Prefer simple, readable code over clever code.
- Check a library's current docs before using it. Do not rely on memory.
- Use only free tools that need no card. Ask before adding any paid service.
- Report real results only. Never say a test passed unless you ran it.

## Rules that must never break
- Every tenant-owned row has a `workspace_id`, protected by query filters and by
  Postgres row-level security.
- Tenant data is reached only through `withWorkspace(...)`.
- Every write locks the workspace first, and saves its audit row in the same transaction.
  The audit row is also what the live updates are made from.
- The AI never changes anything. It fills in a form, our code checks it, and a person approves.
- Passwords and sessions are handled by the auth library, never by our own crypto.

## Git
- This repo is public. Never commit `.env`, keys or passwords.
- Keep `.env.example` up to date, with placeholder values only.
- Work directly on `main`, without other branches.
- A push to `main` changes the live app. If it adds a migration, save it to
  a branch and run the workflow "Update live database" on that branch first, or the live
  API will miss the change. Never ask me to download the code for this.
- Use small commits with clear messages. Ask before you push.
