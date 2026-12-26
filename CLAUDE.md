# Driftline

An AI project workspace that finds delays in team chat and shows which tasks
will slip, by how much, and why.

Read before working:
- `docs/BRIEF.md`: the full brief for all 8 stages (the app is now called Driftline)
- `docs/STAGE-1.md`: the plan for the current stage

## Current stage
Stage 1, Foundation. Do not build anything from a later stage.
Steps 1 to 3 are done. Step 4A works locally and is not live. The code for step 4B
is done. Its live setup is not: see "Set up the live database" in `README.md`.
Build the screens for a feature in the same step as the feature.

## Where things run
- Development: Claude Code in the browser, or a laptop with Docker Desktop.
  In a cloud session, use the Postgres that is already installed there.
- Live app: Vercel, configured in `vercel.json`. Live database: Neon, set up in step 4.
- `npm run check` runs lint, type checks, tests and the build. It needs Postgres running.
- `npm run db:migrate` updates the database. `npm run db:prove` checks the isolation rules.
- `npm run db:live` does both on the live database, from the owner's own computer.
- TypeScript stays on version 6 until typescript-eslint supports version 7.

## How to work
- Do one build step from `docs/STAGE-1.md` at a time, then stop and wait for my OK.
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
- Every write saves its audit row in the same transaction.
- Passwords and sessions are handled by the auth library, never by our own crypto.

## Git
- This repo is public. Never commit `.env`, keys or passwords.
- Keep `.env.example` up to date, with placeholder values only.
- Work directly on `main`, without other branches.
- A push to `main` changes the live app. Do not push step 4A before step 4B: without
  the database settings on Vercel, the live API would crash.
- Use small commits with clear messages. Ask before you push.
