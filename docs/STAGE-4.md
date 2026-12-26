# Stage 4: Risk

Status: done.

## What you can do
Say that a task will be finished later than planned. Driftline then shows which other tasks
move with it, by how many days, and why. Each project has a **Health** page with the
answer in one sentence: "This project will be 3 days late". A bell tells you what you have
to know: your tasks that are due or will be late, and messages that mention you.

## Scope
**In:** the risk engine, the health page, "late" on the list, the board, the projects and in
the task, deadline notifications, @mentions in the chat.

**Not in:** finding delays in the chat (Stage 5), suggesting how to save the date
(Stage 6), emails and messages outside the app, holidays and days off, how much work one
person can do at the same time.

## The idea
A task keeps its plan: a start date and a due date. New is a third date, the **expected
finish**, if that is not the due date. So the plan stays, and the difference between the two
is the delay. In this stage a person types that date. In Stage 5 the AI will suggest it, with
the chat message as proof. The engine does not care who it came from.

**The risk engine has no AI in it.** It is one function in `shared/src/risk.ts`: tasks
and today's date in, forecast out. The same input gives the same answer, always. So it can be
tested, and explained.

## The rules of the engine
For each open task it first looks at everything that this task waits for. This always comes
to an end, because the API refuses links that would make a circle. Then it decides on which day it starts and on which day it is finished:

1. **Nothing is finished in the past.** An open task that was due last week is finished today
   at the earliest.
2. **An expected finish is believed.**
3. **A task that is not started still needs all its days.** Three working days of plan are
   three working days, also when it starts later.
4. **A task goes on the working day after the last thing it waits for.** If both were planned
   on the same day, the same day is fine.
5. **Done and deleted tasks hold up nothing.**
6. **Each late task has exactly one cause.** From "Send the press kit" you follow the chain
   back to the task where the delay began. So the page can say "this one task delays four
   others", and no task is counted twice.

Days are **working days**, Monday to Friday. A task due on Friday and finished on Monday is
one day late, not three.

Example from the tests: Film is due Wednesday, but the studio is only free three working
days later. Cut waits for Film, and the press kit waits for Cut. Both have no free day
between them, so both are three days late too. With a free day in the plan before Cut, Cut
is only two days late.

## Nothing of this is saved
The forecast and the notifications are calculated when someone looks, from the tasks as they
are now. That has three good sides:

- They are never out of date. When the reason is gone, the notification is gone.
- They need no background job, no queue and no new service. The plan was to build
  `worker/` in this stage. It turned out that there is nothing for it to do yet.
- There is no second copy of the truth that could be wrong.

The price is work on each request. With 1,000 open tasks that wait for each other, the API
answers in about 30 ms on a test machine.

For the open project, the browser has all tasks already. It calls the same function itself,
so the board changes at the same moment in which you change a date. For the list of projects and
the bell it asks the API.

**"Today" comes from the browser**, because it is a different day in Tokyo and in New York.
It can only change what this one person sees.

## Notifications

| What | Who sees it |
|---|---|
| Your task is due today, or by the next working day | the person who has the task |
| Your task will be late, by how much and because of which task | the person who has the task |
| A project will be late | owners and admins |
| Someone mentioned you in a chat | the person who was mentioned |

- What you have seen is remembered in your browser, like the unread dot of the chat.
- "3 days late" after "2 days late" is news, so it counts as new again.
- A mention also counts as seen when you have read that chat.
- The list shows at most 30 of your tasks, the most delayed first, and the 20 newest
  mentions. Nobody reads more.

## @mentions
Typing @ in the chat offers the people of the workspace. Arrow keys and Enter pick one.

- **The message stays plain text**: "@Mia Maker, can you look?". Nothing has to be
  translated before the AI reads it in Stage 5.
- **The API decides who is mentioned**, not the browser. It looks for the names of the
  members in the text, and saves who it found in the same transaction as the message.
- One function finds the names, for the API and for the colour on the screen. "@Miami" is
  not Mia, and neither is an email address. With a Mia and a Mia Maker, the longer name wins.
  Two people with the same name are both mentioned.
- The name is saved as it stands in the text, so an old message still looks right after
  someone changes their name.

## Tables
- **tasks** has a new column, `expected_on`.
- **message_mentions**: workspace_id, message_id, user_id, name.
  Primary key: workspace_id + user_id + message_id. This is also the order in which it is searched.

## Isolation
- `message_mentions` has a `workspace_id`, row-level security, and a link to the message
  that carries the workspace. The app role may add and read rows, not change or delete them.
- The risk route reads through `withWorkspace(...)` like every other route.

## API routes
All start with `/api/workspaces/:id`.

| Route | Who | What |
|---|---|---|
| GET /risk?today=2027-01-14 | member | how late each project is, and your own tasks that need attention |
| GET /mentions | member | the last messages that mention you |
| PATCH /tasks/:taskId | member | now also takes `expectedOn` |

## Where things are
```
shared/src/workdays.ts        counting Monday to Friday
shared/src/risk.ts            the engine
shared/src/mentions.ts        finding "@Name" in a text
api/src/modules/risk/         the engine for all projects of a workspace
web/src/pages/HealthPage.tsx
web/src/components/health/Timeline.tsx     the chart
web/src/components/chat/Composer.tsx       writing, with the list of people after @
web/src/lib/notices.ts        what is in the bell, and what of it is new
```
No new library. The chart is plain HTML and CSS.

## Known limits
- **It does not know holidays**, days off, or that one person cannot do two things at once.
- **A task without a due date is never late.** It can still hold up others. The health page
  says how many there are.
- **An expected finish stays until someone changes it.** Once that day has passed and the task
  is still open, the engine uses today.
- **Notifications are only inside the app**, and only for the workspace you have open. The
  app does not send emails yet.
- **What you have seen is remembered per browser.** On a new phone everything is new once.
- Mentions work in the chat, not in comments on tasks.

## Done when
- [x] lint, type checks, tests and build pass
- [x] a delay moves through a chain of tasks, and free days in the plan take some of it away
- [x] 300 random plans keep the rules above
- [x] the engine can follow a chain of 1,000 tasks
- [x] the person at the end of the chain is told why
- [x] an outsider sees no risk and no mentions, and Postgres refuses a mention across workspaces
- [x] a message sent twice mentions someone once
- [x] Playwright: a delay on one screen appears on the other, and a mention rings the bell
- [x] no accessibility problems found by axe on the new screens, light, dark and phone
- [x] clicking a card on the board opens it. That was broken with a mouse since Stage 2: a drag
  began at the first press, so no click arrived. The browser test found it, and now checks it
- [x] tried on the live site: a delay shows on the other screen after 0.8 seconds, and the bell
  rings for the late task and for a mention

## Interview questions after this stage
1. Why is the forecast calculated each time and not saved?
2. A task is three days late. Why can the task after it be only two days late?
3. Why does the API look for the mentioned names itself, when the browser already knows them?
