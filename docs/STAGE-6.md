# Stage 6: Knowledge

Status: built and tested here, not live yet. Built in one go, as asked, without an OK for each step.

## What you can do after this stage
- Write simple documents in a project, and find them again.
- Paste the transcript of a meeting. Driftline proposes the decisions and the action items, each
  with the sentence it comes from. You correct them, and approve.
- Search everything by meaning. "Users cannot sign in" also finds "login page is broken".
- Type a new task, and see at once that a very similar one exists.
- Open "This week": what was finished, what moved, what is late, and what comes next.

## Scope
**In:** documents, meeting notes, decisions, search, a hint about double tasks, the weekly summary.

**Not in:** two people typing in one document at the same time, old versions of a document,
comments on documents, files and pictures, a chat bot that answers questions, recordings (Stage 7).

## Documents
- Plain text with a little Markdown: headings, lists, bold, links. HTML in it is shown as text and
  never runs. Pictures are left out, because loading one tells its server who is reading.
- You press Edit, and then Save. What you typed is remembered in your browser until you saved it.
- **Two people edit the same document:** each document has a version number. Saving sends the
  number you started from. If it is not the newest one, nothing is overwritten, and you see it.
- Every member can write and edit documents, like tasks. Deleting one needs its author, or the
  right to moderate.

## Meetings
The same way as in Stage 5: **the AI proposes, code checks, a person approves.**

1. You paste a transcript into a document of the kind "meeting", and press "Find decisions and tasks".
2. The AI fills in two lists: decisions, and action items with a person and a day, if one was named.
3. Our code throws away every entry whose quote does not stand in the text word for word.
4. You see the lists, change them, and approve. Only then tasks and decisions exist.

The AI must not turn an idea into a decision. "Maybe we should move the launch" is none.

## Search: words and meaning together

**Words** are found by Postgres itself (full-text search). It is exact: names, numbers, codes.
**Meaning** needs an *embedding*: a small AI model turns a text into 384 numbers, so that texts with
a similar meaning get similar numbers. The extension **pgvector** saves them and compares them.
Each method makes its own list, and the places in both lists are added up ("reciprocal rank
fusion"). So something that both found is at the top, and no two kinds of points are compared.

### Where the numbers come from
The model is `all-MiniLM-L6-v2`. It runs **inside our own server**, so no text is sent to anyone for
the search, it costs nothing and needs no key. That is also why search works with the AI turned off.

- It is one file of 23 MB in `api/model/`, with its licence. I compared its results with the original
  file: they agree to 99%.
- It runs as WebAssembly (`onnxruntime-web`), because the normal runtime is too big for Vercel.
- It has **a thread of its own** (`api/model/worker.mjs`). It calculates without a pause, and in the main
  thread everybody else had to wait: while one long document was read, other requests took 802 ms in the middle
  and 1,504 ms at worst. With its own thread it is 10 ms and 42 ms.
- If it cannot be loaded, the search uses only words, and says nothing wrong.
- **The first time live, it could not be loaded.** Vercel puts our code one folder higher than here
  (`api/search`, not `api/dist/search`), so the path to the model was wrong. It also left out one file of
  `onnxruntime-web`, because no import named it. The fixes are in `api/src/search/model-files.ts` and
  `worker.mjs`. To check it before a push, I ran the search from the package that `vercel build` makes.

### The list that is searched
`search_items` has one row for each title and each piece of about 1,000 characters of a task, message, comment,
document or decision. A **trigger** in Postgres fills it, in the same transaction as the change. So
no part of our code can forget it, and a deleted message leaves the search at once.

The 384 numbers are calculated after the answer was sent. Until then they are empty, and **the empty
ones are the list of work**, as in Stage 5: after a crash they are still empty, and the next change
or search goes on. No queue is needed.

### Why there is no index for the vectors
pgvector has a fast index (HNSW), but it looks for the nearest rows of *all* workspaces, and the
rule for one workspace is applied afterwards. A small workspace could get no results at all.
Comparing with every row of one workspace is always right, and the measurement below shows that
it is fast enough for 100,000 items.

## Double tasks
While you type a title, it is compared with the titles of the open tasks in this project. If one is very
similar, you see "Looks like …". It is only a hint, and never stops you. The limit for "similar" comes from
a list of 40 pairs with the right answer (`api/src/evals/task-pairs.json`), not from a feeling. `npm run
search:measure` checks it: **16 of 20 double tasks are found, and 4 of 20 different ones get a wrong hint.**
A lower limit finds more, but warns too often. Two titles with different numbers in them ("Chapter 1",
"Chapter 2") never count as the same.

## This week
Everything comes from the audit log and the risk engine. No AI writes it, so it cannot invent anything.
"Copy as text" puts it into your clipboard, for an email or a chat.

## Tables
- **documents**: workspace_id, id, project_id, kind (doc | meeting), title, body, version, created_by,
  updated_by, created_at, updated_at, deleted_at.
- **decisions**: workspace_id, id, project_id, document_id, text, quote, created_by, created_at, deleted_at.
- **search_items**: workspace_id, project_id, kind, item_id, part, text, words, embedding. Not in the audit
  log, because it only repeats what stands elsewhere.
- **suggestions** gets the kind `meeting` and a `document_id`.

All three have forced row-level security, and links that carry the workspace.

## API routes
All start with `/api/workspaces/:id`.

| Route | What |
|---|---|
| GET, POST /projects/:projectId/documents | list, write a new one |
| GET, PUT, DELETE /documents/:documentId | read with its decisions, save, delete |
| POST /documents/:documentId/read-meeting | the AI makes a suggestion of it |
| DELETE /decisions/:decisionId | a decision that was wrong or is over |
| GET /search?q= | words and meaning |
| GET /projects/:projectId/similar-tasks?title= | the hint for double tasks |
| GET /week?from=&to= | the weekly summary |

## Before it goes live
The live database needs pgvector once. Open the SQL Editor on neon.com and run
`CREATE EXTENSION IF NOT EXISTS vector;`. Our owner login may not be allowed to do that. If it is
missing, the workflow stops before it changes anything.

## Known limits
- **The model knows English best.** Other languages are found by words, and less well by meaning.
- **A transcript of at most 15,000 characters**, because the free AI plan counts words per minute. That
  is about 20 minutes of talking. Longer ones have to be split.
- **A new text is found by meaning a moment later**, by its words at once.

## Done when
- [x] Documents, meetings, search, the hint and the week work in a real browser, also on a phone and in dark mode.
- [x] An accessibility checker (axe) finds nothing on the new screens.
- [x] The isolation tests and the SQL proof cover the three new tables.
- [x] Two people who save the same document lose nothing.
- [x] Search in 100,000 items is measured: 95% under 353 ms on the test computer (see `docs/STAGE-8.md`).
- [ ] The reading of meetings is measured with the real AI. Until now a fake one answered, because there is no key.
- [x] Live.

## Interview questions after this stage
1. Why does the search use words and meaning, and how do you put two lists into one order?
2. Why is there no vector index, and when would you add one?
3. How does a text get into the search, and what happens if the server crashes in between?
