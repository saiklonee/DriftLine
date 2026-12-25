# Driftline

An AI project workspace that finds delays in team chat and shows which tasks
will slip, by how much, and why.

**Status:** Stage 1 (Foundation), build step 1 of 6. The project setup works.
There are no features yet. The plan is in [docs/STAGE-1.md](docs/STAGE-1.md).

## Folders

| Folder | What it is |
|---|---|
| `web` | React app: what people see |
| `api` | Fastify server: checks requests and will save data |
| `shared` | Zod schemas used by both, so they agree on the shape of data |

## Run it on your computer

You need Git and Node.js 22.13 or newer.

```
npm install
npm run dev
```

Open http://localhost:5173. The page should say "The API is running."

The database is not used yet. From build step 2, start it with Docker Desktop:

```
docker compose up -d
```

## Check the code

```
npm run check
```

This runs lint, type checks, tests and the build. GitHub runs the same command
on every push to `main` and every pull request.
