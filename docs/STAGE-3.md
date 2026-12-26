# Stage 3: Live

Status: done.

## What you can do
Two people have the same project open. One moves a card, and it moves on the other screen
too. You see who is there and what they are looking at. Each project has a chat. When your
connection drops, you miss nothing: after it is back, your screen catches up.

## Scope
**In:** live updates for everything from Stages 1 and 2, who is here, project chat,
reconnecting.

**Not in:** "Tom is typing", live cursors, editing the same text together, private
messages, files, notifications and @mentions (both came with Stage 4), reading the chat to
find delays (Stage 5).

## How a change reaches the other screens
The audit log already has one row for every change, saved in the same transaction. So it is
also the list of changes. Each row now has a number: 1, 2, 3 in each workspace, without
gaps.

1. Mia moves a card. In one transaction the API locks the workspace, saves the move, and
   writes audit row 57.
2. In the same transaction it asks Postgres to announce row 57 (`NOTIFY`). Postgres does
   this only if the transaction succeeds, so a change that failed is never announced.
3. Every API server listens to Postgres (`LISTEN`) and passes the news on to the browsers
   that have this workspace open.
4. Leo's browser hears "57: a task moved in this project". It does not hear what is in the
   task. It loads the board again through the normal route, with the normal checks.

Step 4 is one extra request, and it is worth it: there is only one way to read data, so
there is only one place where the isolation rules have to be right.

Why Postgres and not Redis? There can be several API servers, so they need something in the
middle. Postgres is already there, needs no new service, and sends the news in the same
transaction as the change.

## How nothing gets lost
The browser remembers the last number it has seen. When it connects, it says "I have seen
56", and the server answers with everything after it. Because the numbers have no gaps,
nothing can be skipped without anyone noticing.

- **It starts listening first and reads the missed changes second.** The other way round, a
  change between the two would be lost. This way it can arrive twice, and the browser
  ignores numbers it already has.
- **More than 200 missed changes:** the server says "start over" and the browser loads
  everything again.
- **A connection can die without anyone being told**, for example in a tunnel. The browser
  says "I am here" every 20 seconds and the server answers. After 45 seconds without an
  answer the browser connects again. When the device itself says it is offline, it reacts
  at once.
- **Trying again** happens after about 0.3, 1, 2, 4 seconds and so on, up to 30, with a random
  part. Otherwise everyone would come back in the same moment after a restart.
- **"Reconnecting…"** shows only after 3 seconds. Short breaks are normal: the server closes
  every connection after 4.5 minutes, because Vercel ends them at 5.

## Chat
**messages**: workspace_id, id, project_id, author_id, body, created_at, deleted_at.
Primary key: workspace_id + id.

- **The browser makes the id.** If the answer to "send" gets lost, nobody knows whether the
  message arrived. So it is sent again with the same id, and the database keeps it once.
- **You see your message at once**, as "Sending…". Without a network it waits and goes out
  later. If the API refuses it, you can try again or delete it.
- Messages go out one after another, so they keep the order in which you wrote them.
- Messages cannot be edited: Stage 5 will quote them as proof of a delay. The app role may
  only change `deleted_at`, and the database enforces that.

## Who is here
Every browser tells the server which project it shows. The servers tell each other through
the same Postgres channel. Nothing is saved, because it is only true now. Someone whose
connection breaks without a goodbye disappears after about 50 seconds.

## Isolation
- Opening a live connection passes the same checks as every route: logged in, and a member
  of this workspace. An outsider gets 404 before any connection exists.
- Browsers let any website open a WebSocket to any other, with your cookies. So the server
  refuses a connection that does not come from our own address.
- When someone is removed or leaves, their connection is closed right after that change.
- `messages` has a `workspace_id`, row-level security, and links that carry the workspace.
- The news in the database channel has ids and action names only: no titles and no texts.

## Who can do what

| Action | Owner | Admin | Member |
|---|---|---|---|
| Read and write in a project's chat, see who is here | yes | yes | yes |
| Delete your own message | yes | yes | yes |
| Delete someone else's message | yes | yes | no |

## API routes
All start with `/api/workspaces/:id`.

| Route | Who | What |
|---|---|---|
| GET /live?after=57 (WebSocket) | member | changes after 57, new ones, and who is here |
| GET, POST /projects/:projectId/messages | member | 40 at a time, newest first; send |
| DELETE /messages/:messageId | author, or admin | delete |

## Where things are
```
api/src/audit.ts              gives every change its number and announces it
api/src/live/
  channel.ts                  the connection that listens to Postgres
  hub.ts                      which browsers are connected, and what each one gets
  routes.ts                   the WebSocket route with its checks
web/src/lib/
  live-connection.ts          connecting, catching up, trying again. No React
  live.ts                     which change means which data to load again
web/src/components/LiveProvider.tsx   connects the two, while a workspace is open
```

## New library
`@fastify/websocket`, from the makers of Fastify. Free.

## Known limits
- **Changes in one workspace take turns**, because they get numbers without gaps. A change
  takes about 14 ms on a test machine, so this is fine for a team. Different workspaces do
  not wait for each other's numbers, but `NOTIFY` makes all changes take turns for the
  short moment in which they are saved.
- **The listening connection keeps the free Neon database awake** while someone has a
  workspace open, and that uses its free hours. A tab that nobody looks at closes its
  connection after a minute. If the hours ever run out, a different sender such as Redis
  can replace `channel.ts`, and nothing else changes.
- **Logging out on another device** ends an open connection only when it is renewed, after
  at most 4.5 minutes. Until then it can hear that something changed, but not what: loading
  it is refused at once.
- If a live connection cannot be opened, the app still works, and shows changes when a page
  loads its data.

## Done when
- [x] lint, type checks, tests and build pass
- [x] an outsider cannot open a live connection, and a removed member loses theirs
- [x] another website cannot open one with your cookies
- [x] a change that fails is never announced
- [x] after a dropped connection, everything that was missed arrives, exactly once
- [x] the same after more than 200 changes, and after a restart of the server
- [x] a chat message sent twice is saved once
- [x] Playwright: two people, one board, a chat, and a lost network
- [x] tried on the live site: a move shows on the other screen after 0.4 seconds, and after
  the renewal at 4.5 minutes nothing was missed

## Interview questions after this stage
1. A WebSocket drops for ten seconds. How do you know that nothing was missed?
2. Why does the live message say only what changed, and not send the new data?
3. How does a change on one server reach a browser that is connected to another one?
