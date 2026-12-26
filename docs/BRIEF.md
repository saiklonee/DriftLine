# Build: an AI operating system for teams

Build a multi-tenant team workspace where projects, tasks, chat, meeting notes and docs
become context that AI can understand. It turns a messy brief into a plan, spots what is
slipping and why, and takes actions only after a person approves them.

This is my main portfolio project. I must be able to explain every decision in an
interview, so prefer simple, readable code and tell me why at each important choice.

## The demo that must work
1. I paste a messy launch brief. AI proposes tasks, owners, dates and dependencies.
   I edit and approve them.
2. A teammate writes "auth will be 3 days late" in the project chat.
3. AI links this to the Auth task and suggests a 3-day delay, quoting the message.
4. I approve. The risk engine recalculates every dependent task.
5. All open browsers update live. The health page shows what slips, by how much, and why.

## Stack
- TypeScript everywhere, in one repo: `web`, `api`, `worker`, `shared`
- Web: React, Vite, Tailwind, TanStack Query, dnd-kit. Radix, cmdk, GSAP and
  Phosphor icons for the design (added in Stage 1, all free)
- API: Fastify, Zod validation, WebSockets
- Data: Postgres with pgvector, Drizzle, Redis, BullMQ
- Auth: an established library with secure cookie sessions, never hand-written crypto
- Tests: Vitest, plus Playwright for the demo. Docker Compose for local services
- AI: keep all provider calls in one module. Ask me which provider to use, then check
  its current docs before writing code

## Rules that must never break
1. **Tenant isolation:** every tenant-owned row has a `workspace_id`. Enforce it in
   queries and with Postgres row-level security. Cover the API, WebSockets, jobs and
   search with tests.
2. **AI suggests, people approve:** AI output is schema-validated and saved as a pending
   suggestion with its source. It never changes projects or tasks directly.
3. **Dates come from code:** a deterministic, tested risk engine calculates delays. AI
   only explains the result. Reject dependency cycles.
4. **Everything is audited:** each human or AI-suggested change records who, what, when,
   before and after, and who approved it, in the same transaction as the change.
5. **Workspace text is untrusted:** instructions inside messages, briefs or documents
   must not control the AI. Recheck the user's permissions when an action is approved.
6. **Jobs are safe to retry:** a repeated job or double-clicked approval applies once.
7. The app stays usable when the AI provider is down.

## Roles
- Owner: everything, including deleting the workspace
- Admin: members, projects and approvals
- Member: tasks, comments, chat, and approvals in projects they belong to

## Stages
1. **Foundation:** sign-up, workspaces, invites, roles, tenant isolation, audit log
2. **Work:** projects, tasks, board, comments, dependencies
3. **Live:** realtime updates, presence, project chat, reconnect without missing changes
4. **Risk:** risk engine, health page, deadline notifications
5. **AI planning:** brief to plan, delay and blocker detection, approvals screen
6. **Knowledge:** simple docs, pasted meeting transcripts turned into decisions and
   action items, semantic search with links to sources, duplicate task detection,
   weekly health summary
7. **Integrations:** GitHub first, then calendar and email. Audio transcription last
8. **Proof:** deployment, seeded demo workspace, load tests, README with architecture
   diagram, tradeoffs, failure cases and measured results

## Design
Calm, dense and fast, like a tool people use all day. No purple gradients, glowing cards
or generic AI look. Support light and dark themes, keyboard use and mobile. Every screen
needs loading, empty and error states.

## Targets to measure, not claim
- Semantic search under 1 second with 100,000 indexed items
- No cross-workspace access in the isolation tests
- 100% of AI-suggested changes traceable in the audit log
- Correct recovery after a worker crash and a dropped WebSocket

Also create a small labelled set of messages to measure how often delay detection is
right, wrong or missed. Report real numbers only.

## How to work
- Start with a short plan for Stage 1 only: tables, API routes, folders and main risks.
  Wait for my approval before coding.
- Build one stage at a time. Do not start the next until I say so.
- A stage is done when lint, type checks, tests and build pass, and you have used the
  feature in a real browser.
- After each stage, tell me what works, what does not, and three interview questions
  I should now be able to answer.
- Do not add features outside the current stage. Keep secrets out of git and maintain
  `.env.example`.
