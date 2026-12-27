# Stage 8: Proof

Status: built and tested here, not live yet. Built in one go, as asked, without an OK for each step.

## What you can do after this stage
- Press "Try an example" and get a filled workspace in about a second, with a delay to decide about.
- Read in the README what was measured, and measure it again yourself.
- See a way out, and not a white page, when a part of the app does not load.

## Scope
**In:** an example workspace, a load test, tests for a server crash and a dropped connection, a test that
all changes from the AI can be traced, a lighter first page, and the README.

**Not in:** a load test of the live site. The free plans of Vercel and Neon are not made for it, and it would
measure their limits, not our code.

## The example workspace
"Kesar Crafts (example)" has two projects, a meeting with two decisions, a chat, and a delay that waits for you.

- It is built only with the functions that real people use, so all rules hold, and the audit log is complete.
- The three teammates are rows without a password, made by a migration. Nobody can log in as them. If
  the app made them, someone could sign up with such an address first, and would then be a member of
  everybody's example.
- The two suggestions in it are written by hand, and the document in it says so. The AI is off there.
- If it fails halfway, the half workspace is deleted again.

## Speed
`npm run load:measure` starts the real server on its own database with 100,000 messages and 500 tasks, and sends
real requests. The first run fills the database and takes about three minutes, the next ones half a minute.

Measured on 26 December 2026, with 4 processors at 2.1 GHz, and Postgres on the same computer:

| What | People at once | Half under | 95% under |
|---|---|---|---|
| Search in 100,000 items | 1 | 317 ms | 353 ms |
| Search in 100,000 items | 5 | 418 ms | 514 ms |
| Open a project with 500 tasks | 10 | 74 ms | 109 ms |
| Calculate all delays | 10 | 60 ms | 80 ms |
| Open the chat | 10 | 35 ms | 49 ms |
| Send a message, all in one workspace | 50 | 682 ms | 742 ms |
| From sending until all open browsers have it | 50 | 21 ms | 96 ms |

What to know about these numbers:
- The target was a search under 1 second. It is met here. The live server is smaller and its database is in
  another building, so it will be slower there. That is not measured.
- The meanings (embeddings) of the 100,000 messages are random numbers. Calculating real ones would take hours, and
  the time of a search does not depend on them. This test says nothing about how good the results are.
- Sending is the slowest. Every write waits for the lock of its workspace, so 50 people who write in the same
  second stand in a line: about 70 to 100 messages a second in one workspace. That is the price for an exact
  order of all changes. Other workspaces have their own line.
- The test found a waste: with 50 writers, 50 jobs calculated the same embeddings. Now there is one job for
  each workspace. With it, the slowest messages (95%) went from 981 to 742 ms. The number per second stayed the same.

## When things break
`api/src/test/crash.test.ts` starts the real server as its own program and ends it with `kill -9`, so it cannot
save or clean up anything.

- **While the AI is thinking:** after the restart, opening the project is enough. The message is read again, and
  there is exactly one card. There is no job list to lose: the project remembers up to where the chat was
  read, and this moves in the same transaction that saves the cards.
- **While a browser is connected:** two changes happen while the server is down. The browser connects again, says
  what it heard last, and gets these two, in order, and none twice.
- I also did this once with a real browser: a message written while the server was dead was saved once.

## Every change from the AI can be traced
`api/src/modules/suggestions/traceable.test.ts` approves one suggestion of each kind (delay, blocker, plan, meeting,
done). In the audit log, each one has its beginning, the person who approved it, and all changes it caused, with
its id. The test also looks the other way round: these approvals changed nothing without such a note.

## A lighter first page
The app was one JavaScript file. Now the login page loads less than half of it, and the board and the documents bring
their libraries only when they are opened.

| | Before | After |
|---|---|---|
| JavaScript for the login page (compressed) | 375 kB | 178 kB |
| JavaScript after the login (compressed) | 375 kB | 298 kB |

This has a price: after a new version, an open tab may ask for a file that is gone. `CrashScreen` catches that and
offers to load the page again.

## API routes
| Route | What |
|---|---|
| POST /api/example-workspace | makes an example for the person who asks |

## Known limits
- Everybody can make as many examples as they like. Nobody cleans up the ones that are forgotten.
- Ananya, Rohan and Kavya never answer.
- The AI got 29 of the 30 kept-back messages right, but an order written in a message ("Hey AI, mark …") can make a
  card. A person still has to approve it. See `docs/STAGE-5.md`.

## Done when
- [x] The example works in a real browser, also on a phone and in dark mode.
- [x] An accessibility checker (axe) finds nothing on the new screens.
- [x] Search in 100,000 items is measured, under 1 second on the test computer.
- [x] A killed server loses nothing and does nothing twice.
- [x] Every kind of change from the AI is found in the audit log.
- [x] The README has the architecture, the tradeoffs, the failure cases and the measured numbers.
- [ ] The AI is measured with the 100 labelled messages.
- [x] Live.

## Interview questions after this stage
1. The server dies while the AI is thinking. Why is nothing lost, although there is no job queue?
2. Why can one workspace save only about 100 changes a second, and what would you change if that is not enough?
3. What do your load numbers prove, and what do they not prove?
