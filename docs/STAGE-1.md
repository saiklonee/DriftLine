# Stage 1: Foundation

## Scope
**In:** sign-up and login, create a workspace, invite by link, three roles and
roles that owners make themselves, tenant isolation, audit log, profile photos, workspace
logos, light and dark theme, and loading, empty and error states on each screen.

**Not in:** projects, tasks, chat, WebSockets, jobs, AI, sending email. Redis,
BullMQ and pgvector are added in the stage that first uses them.

## Tables

**Auth library tables** (made by Better Auth): user, session, account,
verification, rate_limit (login tries). They have no `workspace_id`, because one user can
be in many workspaces.

**workspaces**: id, name, slug (unique), logo, created_by, created_at, deleted_at.
Deleting only sets `deleted_at`, so the audit history survives. The logo is a small
picture saved as text. A person's photo is saved the same way, in the library's
`user.image`.

**workspace_members**: workspace_id, user_id, role (owner | admin | member),
custom_role_id, job_title, created_at. The job title is only text, such as "Web designer".
What someone may do comes from the role alone. Primary key: workspace_id + user_id. Index on user_id.

**custom_roles**: id, workspace_id, name, powers, created_at. A role that an owner made, such
as "Team lead". Someone who has it is a member with extra powers: role is `member`, and
`custom_role_id` points here. The link includes the workspace_id, so the database refuses a
role of another workspace. A name is used once per workspace.

**invites**: id, workspace_id, email, role (admin | member), custom_role_id, token_hash (unique),
invited_by, expires_at (7 days), accepted_at, revoked_at. Only the hash of the
token is stored.

**audit_log**: id, workspace_id, actor_user_id, action, entity_type, entity_id,
before (jsonb), after (jsonb), request_id, created_at. The app role may only
INSERT and SELECT.

## Tenant isolation
Each request passes these checks in order:
1. Has a session? If not, 401.
2. Is a member of this workspace? If not, 404 (403 would confirm it exists).
3. Does the role allow this action? If not, 403.
4. Lock 1: the query filters by `workspace_id`.
5. Lock 2: Postgres row-level security (RLS) hides other workspaces' rows.

`withWorkspace(userId, workspaceId, tx => ...)` opens a transaction and sets
`app.user_id` and `app.workspace_id` for that transaction only. Connections are
pooled, so a value set for the whole connection could leak into the next request.
If a value is missing, policies match no rows. RLS trusts the workspace id it is
given, so `withWorkspace` also checks membership before it runs any work.

Details to get right:
- Migrations use an owner role. The app uses a limited role that cannot bypass
  RLS. Tenant tables use FORCE ROW LEVEL SECURITY.
- "My workspaces" has no workspace yet, so two read-only policies let a user see
  their own membership rows and the names of those workspaces. Both switch off
  once a workspace is set.
- `withWorkspace` treats a deleted workspace as not found.
- Four more doors cover the moments before a membership exists: `withMyWorkspaces`
  reads your list, `withNewWorkspace` creates a workspace under a new id, and
  `withInvite` and `withInvitedWorkspace` open an invite link and join.
- An audit row must name the current user as the actor, so it cannot be faked.
- Accepting an invite happens before membership. The app sets the hash of the link's
  token as `app.invite_hash`, and two read-only policies then show the one open invite
  with that hash and the name of its workspace. (The first plan was a database
  function that skips the policies. This needs no such exception.)

## API routes

| Route | Who | What |
|---|---|---|
| ALL /api/auth/* | anyone | sign-up, login, logout (library) |
| GET /api/me | signed in | current user |
| GET /api/workspaces | signed in | workspaces I belong to |
| POST /api/workspaces | signed in | create, creator becomes owner |
| GET /api/workspaces/:id | member | name and my role |
| PATCH /api/workspaces/:id | admin | rename |
| PUT /api/workspaces/:id/logo | admin | change or remove the logo |
| DELETE /api/workspaces/:id | owner | soft delete, type the name to confirm |
| GET /api/workspaces/:id/members | member | people and roles |
| PATCH /api/workspaces/:id/members/:userId | admin | change role |
| PUT /api/workspaces/:id/members/:userId/job-title | admin, or yourself | set or remove a job title |
| DELETE /api/workspaces/:id/members/:userId | admin, or yourself | remove or leave |
| GET /api/workspaces/:id/roles | member | the roles that owners made |
| POST /api/workspaces/:id/roles | owner | make a role |
| PUT, DELETE /api/workspaces/:id/roles/:roleId | owner | change, delete |
| GET, POST /api/workspaces/:id/invites | admin | list, create |
| DELETE /api/workspaces/:id/invites/:id | admin | revoke |
| POST /api/invites/preview | link holder | workspace name and role |
| POST /api/invites/accept | signed in | join |
| GET /api/workspaces/:id/audit | admin | newest first, cursor pages |

An owner can do everything an admin can. The invite token goes in the request
body, so it stays out of server logs.

Role rules:
- Only an owner can make or remove an owner.
- The last owner cannot leave or be demoted.
- Admins cannot change owners.
- A custom role can have these powers: assign tasks, manage projects, invite people, delete
  what others wrote, see the audit log. Where a table in these documents says "admin", someone
  with the matching power may do it too.
- Changing people's roles and removing people stays with owners and admins. Making roles and
  deleting the workspace stays with owners.
- Nobody can give a role that may do more than their own.
- Deleting a custom role makes its people normal members, each with an audit entry.

## Folders

```
docker-compose.yml          Postgres only for now
.env.example
shared/src/
  schemas/                  Zod schemas
  permissions.ts            can(access, action): one table of rules
api/src/
  build-app.ts              builds the Fastify app, so tests can use it
  index.ts                  starts the server
  auth.ts                   Better Auth setup
  db/
    schema.ts               Drizzle tables for workspaces
    auth-schema.ts          Better Auth's five tables
    local-roles.sql         creates the owner and app logins, local and CI only
    create-live-logins.ts   creates them on Neon, with random passwords (npm run db:live)
    prove-isolation.sql     quick check of the RLS rules (npm run db:prove)
    migrations/             includes the RLS policies
    withWorkspace.ts        the only ways to reach tenant data
  audit.ts                  writeAudit(tx, ...)
  modules/
    access.ts               checks that every module shares
    workspaces/  members/  invites/  audit/     routes.ts + service.ts in each
  test/
    isolation.test.ts       the most important test file
    every-route.test.ts     404 for outsiders, and no change without an audit row
    create-test-database.ts builds driftline_test before the tests run
web/src/
  index.css                 colours, fonts and surfaces: the design system
  pages/  components/       components/ui has the basic parts: button, dialog, field
  lib/
e2e/invite.spec.ts          the main path in a real browser, as two people (Playwright)
```

`worker/` is created in Stage 5, when the first job exists. Stage 4 turned out to need none.

## Screens
Sign up and log in, workspace list and create, accept invite, members, audit log,
settings. Calm and dense: one accent colour, thin borders, no gradients.

## Main risks

| Risk | What we do |
|---|---|
| A new table is added without RLS | A test lists every table with `workspace_id` and fails if RLS is off |
| Someone queries outside `withWorkspace` | The database handle is not exported, and RLS returns no rows |
| Two owners demote each other at once | Lock the workspace row, then count the owners left |
| Invite link is forwarded or used twice | Email must match, 7-day expiry, single use, can be revoked |
| Another site submits a form as the user (CSRF) | SameSite cookie and an Origin check on every write |
| Emails are not verified yet | Known gap until Stage 7, written in the README |

## Build steps
Stop after each one and wait for approval.
1. Repo, Docker Compose, lint, type checks, CI (done)
2. Tables, database roles, RLS policies (done)
3. `withWorkspace` and isolation tests, before any route exists (done)
4. Auth and workspaces, with their screens (done)
   - 4A: on your own machine: sign up, log in, workspace list and create, settings (done)
   - 4B: Neon and the live site, and a limit on password guesses (done)
5. Invites, roles, audit log, with their screens: accept invite, members, audit log (done)
6. Polish (mobile, keyboard, light and dark) and the Playwright test (done)

Screens were first planned for step 6 only. They now come with each step, so every
feature can be tried by hand as soon as it is built.

## Done when
- [x] lint, type checks, tests and build pass
- [x] a user of workspace A gets 404 on every route of workspace B
- [x] raw SQL as the app role returns no rows from workspace B
- [x] every write has an audit row, and a failed audit undoes the write
- [x] the app role cannot update or delete audit rows
- [x] the last owner cannot be removed, even with two requests at once
- [x] Playwright: sign up, create, invite, join as a second user
- [x] used by hand in a real browser: light, dark, mobile, keyboard

## Interview questions after this stage
1. Why use row-level security if your queries already filter by workspace_id?
2. How does RLS stay safe when database connections are pooled?
3. Why is the audit row in the same transaction as the change?
