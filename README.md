# Driftline

An AI project workspace that finds delays in team chat and shows which tasks
will slip, by how much, and why.

Someone writes in the chat: "The payment keys are late, I need 3 more days." A card below the message
shows which tasks this moves, and that the shop opens three days later. One click changes the dates. Nothing
changes without that click, and the audit log remembers where it came from.

**Status:** all 8 stages are built. They are on [the live site](https://web-hcj2.vercel.app).
The end of each stage document says what is still open. After signing up, press
**Try an example** to get a filled workspace.

| Stage | What it added |
|---|---|
| [1 Foundation](docs/STAGE-1.md) | accounts, workspaces, invites, roles, audit log, isolation between workspaces |
| [2 Work](docs/STAGE-2.md) | projects, tasks, board, "waits for", comments |
| [3 Live](docs/STAGE-3.md) | changes appear at once, chat, who is here |
| [4 Risk](docs/STAGE-4.md) | what will be late, by how much, and why |
| [5 AI](docs/STAGE-5.md) | finds delays in the chat, makes a plan from a brief |
| [6 Knowledge](docs/STAGE-6.md) | documents, meetings, decisions, search by meaning, the week |
| [7 Integrations](docs/STAGE-7.md) | GitHub, calendar, email, recordings |
| [8 Proof](docs/STAGE-8.md) | example workspace, load test, crash tests |

## How it works

```mermaid
flowchart LR
  browser["Browser<br/>React"]
  github["GitHub"]
  calendar["Calendar app"]
  subgraph vercel["Vercel"]
    api["API<br/>Fastify"]
    model["Small model<br/>meaning of a text"]
  end
  subgraph neon["Neon"]
    db[("Postgres<br/>row-level security<br/>pgvector")]
  end
  ai["AI service<br/>Groq"]
  mail["Email service<br/>Brevo"]
  browser -- "requests" --> api
  api -- "live changes (WebSocket)" --> browser
  github -- "signed webhook" --> api
  calendar -- "secret link" --> api
  api --> model
  api -- "one transaction for each request" --> db
  db -- "NOTIFY" --> api
  api -- "asks, outside any transaction" --> ai
  api --> mail
```

What happens when you change something:

1. The API checks the login and the form of the request.
2. `withWorkspace(...)` opens a transaction and tells Postgres who you are and which workspace you are in.
   From here on, Postgres itself hides the rows of all other workspaces.
3. The workspace is locked, so changes happen one after the other and get a number.
4. The change and its audit row are saved together, or not at all.
5. Postgres tells all servers, and they tell the open browsers. The audit row is the message.

## Decisions, and what they cost

| Decision | Why | What it costs |
|---|---|---|
| Row-level security as a second wall behind the query filters | A forgotten filter shows nothing, instead of the data of others | Policies are written by hand, and each request needs a transaction |
| Each write locks its workspace | An exact order of changes, so a browser can ask "what came after 41?" | About 70 to 100 changes a second in one workspace |
| The audit log is also the source of the live updates | One truth, and nothing can be missing in one of them | Every change must write exactly one entry with the right fields |
| The AI only fills in a form, and code calculates the dates | Wrong or manipulated answers cannot change data | A person has to click |
| No job queue. The database remembers what is not done yet | Nothing extra to run or to pay for, and a crash loses nothing | Forgotten work starts again only when someone opens the project |
| Search looks at every item, without a vector index | Exact results, and fast enough for 100,000 items | Gets slower with every item. A larger workspace needs an index |
| The model for search runs in our own server | No text leaves the server for a search, and it is free | A larger server, and the first search after a pause waits for the model to load |

## When something fails

| What fails | What happens |
|---|---|
| The server dies while the AI is thinking | The message is read again later. Exactly one card appears. Tested with `kill -9` |
| The live connection is cut | The browser connects again and gets everything it missed, once. Tested with `kill -9` |
| You write a chat message without a network | It waits in the browser and is sent later, once |
| The AI service is down or used up | Everything else works. Messages wait, and the page says so |
| The model for search is missing | Search still finds words |
| Two people save the same document | The second one is told, and both texts are still there |
| GitHub sends news twice or in the wrong order | Older and repeated news changes nothing |
| A message gives orders to the AI | At worst a wrong card appears, with that message as its source |
| A new version comes out while a tab is open | A page explains it and offers to load again |

## Measured

On 26 December 2026, on a computer with 4 processors (2.1 GHz) and Postgres on the same computer. **The live site is
smaller, and was not measured.** [docs/STAGE-8.md](docs/STAGE-8.md) explains how, and what the numbers do not say.

| What | People at once | Half under | 95% under |
|---|---|---|---|
| Search in 100,000 items | 1 | 317 ms | 353 ms |
| Search in 100,000 items | 5 | 418 ms | 514 ms |
| Open a project with 500 tasks | 10 | 74 ms | 109 ms |
| Calculate all delays | 10 | 60 ms | 80 ms |
| Send a message, all in one workspace | 50 | 682 ms | 742 ms |
| From sending until all open browsers have it | 50 | 21 ms | 96 ms |

- **Isolation:** a test calls every route of the API as a stranger, and nobody can read or change another
  workspace. It fails when a new route is missing in it. `npm run db:prove` checks the same with plain SQL.
- **Traceability:** one change of each of the five kinds of suggestions was followed through the audit log, in both directions.
- **"This task exists already":** the hint found 16 of 20 doubles, and was wrong for 4 of 20 other pairs.
- **How well the AI finds delays, first round:** 63 of 70 labelled messages were completely right. Of 40 delays and
  blockers it found 36 and missed 4, and it made 5 wrong cards. I improved it after that, so this is not the final number.
  30 more messages are kept back for that, see [docs/STAGE-5.md](docs/STAGE-5.md).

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

   Since Stage 6 the database needs the extension `vector`. With an older local database,
   also run `docker compose down -v` first.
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
- Search does not use Groq. A small model in our own server turns texts into numbers.
- [docs/STAGE-5.md](docs/STAGE-5.md) has the details.

## Known gaps

- Email addresses are not verified, so someone could sign up with an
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
- Without a key for the email service, Driftline sends no emails. You send the invite link yourself, and
  nobody can set a new password alone.
- Of the services outside, only Groq was used for real, and only for reading the chat. The tests play GitHub, Brevo and the
  other uses of Groq, in the documented form.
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
   In Neon's SQL editor, run this once. Search needs it, and our own logins may not do it:

   ```
   CREATE EXTENSION IF NOT EXISTS vector;
   ```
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
5. Optional, also in Vercel, as **Sensitive** and for **Production** only. Deploy again after it.
   - `AI_API_KEY`: your key from Groq. Without it the AI cannot be turned on.
   - `EMAIL_API_KEY` and `EMAIL_FROM`: your key from [Brevo](https://www.brevo.com) and the sender you
     confirmed there. Without them no emails are sent.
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

Nine more tests use the whole app in a real browser: signing up and joining, two people on one board, a
brief that becomes a plan, a message that moves a task, a meeting that becomes decisions, search, GitHub, calendar,
emails, recordings, the example, and a part of the app that does not load. A small program plays the AI and the
email service there, so they need no key.

```
npx playwright install chromium
npm run test:e2e
```

The first line downloads the browser and is needed once. The test starts the app by
itself. Stop your own `npm run dev` first, because some tests need the program that plays the
AI. Each run adds twelve made-up accounts to your development database.

To measure the speed yourself, run `npm run load:measure`. It makes its own database, `driftline_load`,
which needs about 300 MB, and the first run takes about three minutes.

On every push to `main` and every pull request, GitHub runs `npm run check`, the
migrations, `npm run db:prove` and the browser test on an empty Postgres.
