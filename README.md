# Driftline

An AI project workspace that finds delays in team chat and shows which tasks
will slip, by how much, and why.

**Status:** Stages 1 (Foundation), 2 (Work), 3 (Live), 4 (Risk) and 5 (AI) are built. On
[the live site](https://web-hcj2.vercel.app) you can create a workspace, invite people and
give them roles, plan projects with tasks on a list or a board, say which task waits for
which, comment, and chat. You see what others do at once, and who is there. When a task will
be finished later than planned, you see what else will be late, by how much, and why. An
audit log keeps every change.

The AI reads the project chats, if the owner turns it on. Someone writes "auth will be 3 days
late", and a card below the message shows what else would move. It also turns a brief into a
plan. It never changes anything by itself: a person approves each suggestion. Browser tests play through the main paths on every push.
The plans are in [docs/STAGE-1.md](docs/STAGE-1.md), [docs/STAGE-2.md](docs/STAGE-2.md),
[docs/STAGE-3.md](docs/STAGE-3.md), [docs/STAGE-4.md](docs/STAGE-4.md) and
[docs/STAGE-5.md](docs/STAGE-5.md).

## Folders

| Folder | What it is |
|---|---|
| `web` | React app: what people see |
| `api` | Fastify server: checks requests, saves data and sends live updates |
| `shared` | Used by both: the shape of all data (Zod), the risk engine, and the dates of a plan |

## Run it on your computer

You need Git and Node.js 22.13 or newer.

```
npm install
```

Then set up the database below, start the app with `npm run dev`, and open
http://localhost:5173.

## Set up the database

1. Copy `.env.example` to `.env`. The values already work on your own machine. If you
   have an older `.env`, copy it again: step 4 added two settings.
2. Start Postgres with Docker Desktop. The first start also creates two logins:
   `driftline_owner` for migrations and the limited `driftline_app` for the app.

   ```
   docker compose up -d --wait
   ```

   If you started this database before build step 2, those logins are missing.
   Run `docker compose down -v` first. It deletes the old local database.

   If you set it up during build step 2, the tests need one more permission:

   ```
   docker compose exec postgres psql -U postgres -c "ALTER ROLE driftline_owner CREATEDB"
   ```
3. Create the tables, then check that one workspace cannot see another:

   ```
   npm run db:migrate
   npm run db:prove
   ```

Without Docker, for example in a cloud session with Postgres installed, replace
step 2 with:

```
service postgresql start
su postgres -c "createdb driftline"
su postgres -c "psql -d driftline -v ON_ERROR_STOP=1" < api/src/db/local-roles.sql
```

To change a table, edit `api/src/db/schema.ts`, then run
`npm run db:generate -w api` to create a migration. A new workspace table also
needs grants and row-level security policies, written by hand as in
`api/src/db/migrations/0001_row_level_security.sql`.

## Design

- Colours, surfaces and type live in `web/src/index.css`. The app follows the device's
  light or dark setting, and the user menu can override it.
- Graphite for the app, cobalt for actions. Amber is only for things that are late.
- `web/src/components/ui` has the basic parts. Dialogs and menus use Radix, which is
  what shadcn/ui is built on, so the keyboard and screen readers work.
- GSAP does two things: the folders, and the delay story on the login page. People who
  ask their device for less motion get neither.

## The AI

- It reads and proposes. Code calculates every date and checks every answer, for example
  that the quoted words really are in the message. A person decides.
- Text from people is data. A message with orders for the AI can at worst lead to a wrong
  card, which shows that message as its source.
- It is off until the owner turns it on. Then new chat messages go to Groq, with the names of
  the members and the open tasks of that one project, and never what was written before.
- To use it on your computer, put a free key from [Groq](https://console.groq.com) into `.env`
  as `AI_API_KEY`, and restart. Without a key, everything else works.
- `npm run ai:measure` sends 100 made-up messages to the real AI and counts the mistakes.
- [docs/STAGE-5.md](docs/STAGE-5.md) has the details.

## Known gaps

- Email addresses are not verified until Stage 7, so someone could sign up with an
  address that is not theirs. Sign-up also shows whether an email has an account.
- Because of that, an invite link works like a key. If its address has no account yet,
  anyone holding the link can create one with that address and join. Send the link
  privately, and cancel it if it goes to the wrong person.
- Photos and logos are shrunk to 128 x 128 in the browser, a few KB each, and saved in
  the database. That needs no extra service, but every list carries its pictures along.
  Larger files would need file storage.
- The live connection needs one database connection that stays open, so the free database
  cannot go to sleep while someone has a workspace open. A tab nobody looks at closes its
  connection after a minute. [docs/STAGE-3.md](docs/STAGE-3.md) has the details.
- What you have read in a chat is remembered in your browser, not in your account.
- All workspaces share one free plan of the AI service. When it is used up, the messages wait
  and are read later.
- Driftline does not send emails yet, so you send the invite link yourself.
- Logging in is limited to five tries a minute from one internet address. Someone
  with many addresses could still guess slowly, and people who share one address, as
  in an office, share the limit.

## Deploy on Vercel

Import this repo as one project. Two settings matter:

- **Root Directory:** leave it empty (the repo itself), not `web`.
- **Framework Preset:** Services.

`vercel.json` does the rest. It builds `web` and `api` together and sends every
`/api` request to `api`. Vercel installs each part on its own, so `shared` lists
TypeScript as a normal dependency: it must compile itself during every install.

## Set up the live database

This is done for the live site. To set up another copy, do it once, on your own
computer and before the first deploy: without these settings the live API cannot start. Passwords go only into two files that Git
ignores and into Vercel. Never put them in the repo or in a chat.

1. Create a free project at [neon.com](https://neon.com). Choose Postgres 16, which is
   what the tests use, and the region AWS US East 1 (N. Virginia), next to the Vercel
   server. Then press **Connect** and copy the connection string.
2. Run this and paste the connection string when it asks:

   ```
   npm run db:live
   ```

   It creates the two logins with random passwords, creates the tables, and runs the
   same isolation check as `db:prove` on the live database. It ends with
   `All rules hold.` If it stops halfway, run it again.

   Do not create the logins on Neon's website. Logins made there may skip row-level
   security, and then workspaces could see each other.
3. In Vercel, open the project, then **Settings**, then **Environment Variables**. Paste
   the whole text of `.env.vercel`. Choose **Production** only.
   Preview builds of other branches therefore show the screens, but login fails there.
4. In GitHub, open the repo's **Settings**, then **Secrets and variables**, then
   **Actions**. Press **New repository secret**, name it `LIVE_DATABASE`, and paste the
   whole text of `.env.live`.
5. For the AI, add one more variable in Vercel: `AI_API_KEY`, with your key from Groq. Choose
   **Sensitive** and **Production** only, and deploy again. Without it the AI cannot be turned on.
6. Delete `.env.vercel`. Keep `.env.live` somewhere private.

After a change to the tables, update the live database before the change reaches `main`.
In GitHub, open **Actions**, then **Update live database**, press **Run workflow** and
choose the branch with the change. It runs `npm run db:live` with the saved logins and
only adds what is new. Nothing has to be downloaded.

The owner login is saved in GitHub and not in Vercel, so the live app itself never has
the right to change tables. People who can push to this repo can use the secret. Pull
requests from forks cannot.

The app connects through Neon's pooled address, which lends a connection to one
transaction at a time. That is safe here because `withWorkspace` sets the user and
workspace for that one transaction only.

## Check the code

```
npm run check
```

This runs lint, type checks, tests and the build. The tests need Postgres running,
as set up above. They build their own database, `driftline_test`, from scratch on
each run, so your development data is never touched.

Three more tests use the whole app in a real browser. In the first, someone signs up,
creates a workspace and invites a second person, who signs up on a phone-sized screen and
joins. The first person then makes a role, and the second gets its power at once. In the second, two people have the same project
open: one drags a card and the other sees it move, and a chat message written without a
network arrives later. In the third, a brief becomes a plan, and a message in the chat moves
a task after an approval. A small program plays the AI there, so it needs no key.

```
npx playwright install chromium
npm run test:e2e
```

The first line downloads the browser and is needed once. The test starts the app by
itself. Stop your own `npm run dev` first, because the third test needs the program that plays
the AI. Each run adds six made-up accounts to your development database.

On every push to `main` and every pull request, GitHub runs `npm run check`, the
migrations, `npm run db:prove` and the browser test on an empty Postgres.
