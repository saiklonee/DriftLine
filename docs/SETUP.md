# Set up Driftline

How to run it on your computer, check the code, and put your own copy online.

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
