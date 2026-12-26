# Stage 7: Integrations

Status: built and tested here, not live yet. Built in one go, as asked, without an OK for each step.

## What you can do after this stage
- Connect a project to a GitHub repository. A pull request that mentions `T-12` shows up at task 12.
- When it is merged, Driftline asks: "Is this task done?" You say yes, or dismiss it.
- See your tasks and the project deadlines in Google Calendar, Outlook or Apple Calendar.
- Invite people by email, and set a new password when you forgot yours.
- Upload the recording of a meeting, and get the transcript.

## Scope
**In:** GitHub pull requests, a calendar link for each person, two kinds of email, recordings up to 4 MB.

**Not in:** changing anything on GitHub, issues and commits, writing into your calendar, reminders by
email (they need a clock that runs all day), recording inside the browser.

## GitHub

### How it is connected
In the settings of a project you get an address and a secret, and paste both into the webhook settings
of the repository. GitHub then calls our address when a pull request changes. We never get a key
for the repository, so Driftline cannot read or change any code.

### Why a stranger cannot send us fake news
Our address is public. GitHub signs every call with the secret (HMAC-SHA256), and we calculate the same
signature from the raw bytes. If it differs, the call ends there, **before any database query**.

- The secret is not saved. It is calculated from our own server secret and the id of the connection. So a
  stolen copy of the database has no secrets in it, and we can still show it to you again.
- All other routes refuse changes that do not come from our own website. This is the only one that does
  not ask for that, and a test checks that it stays the only one.

### Whose rights does it use?
There is no logged-in person when GitHub calls. The call acts for the person who connected the
project, through the same `withWorkspace(...)` as everybody else. When they leave the workspace, the
connection stops, and the settings say so.

### What happens with a pull request
1. We look for `T-12` in its title, its text and the name of its branch. Without one, nothing is saved.
2. The task gets a link with the state: open, draft, merged or closed.
3. **News in the wrong order:** GitHub does not promise an order, and may send the same news twice.
   Each one has a time. Older news than what we have is ignored, and the same news again changes nothing.
4. When it is merged, and no other pull request of the task is open, a suggestion appears. As always, a
   person approves it. A merge alone moves no task: maybe something is still missing.

## Calendar
Every person gets a secret address for each workspace, which a calendar app reads every few hours. It has
your open tasks on the day when they will really be finished, with "(3 days late)", and the project deadlines.

- The address works without a login, because calendar apps cannot log in. So it is long and random,
  the database keeps only its hash, and it is shown once. A new link makes the old one stop.
- It shows only what this person may see. It disappears together with the membership.

## Email
Without a key, the app works as before: you send the invite link yourself, and there is no "Forgot your
password?".

- **Invites:** at most 20 emails per workspace in 24 hours, so nobody can use us to send spam. If the email
  fails, the invite still exists, and you see the link.
- **New password:** Better Auth does this. The link works once, for one hour, and ends all sessions. The answer
  is always the same, so nobody can find out who has an account.
- **The service** is Brevo: 300 emails a day, free, without a card. It is the only file that knows it
  (`api/src/email/provider.ts`), so another one can replace it.

## Recordings
The file goes through our server to the AI service (Whisper, at Groq) and is not saved. The text appears in
the form, and you correct it before you save. It counts as one question to the AI of the day.
Vercel accepts requests up to 4.5 MB, so a recording can have 4 MB. That is about 8 minutes in the
usual quality of a phone, or 30 minutes at 16 kbit/s.

## Tables
- **github_connections**: workspace_id, id, project_id, repository, confirmed_at, created_by, created_at.
- **task_pull_requests**: workspace_id, project_id, task_id, repository, number, title, url, state, author, changed_at.
- **calendar_feeds**: workspace_id, user_id, token_hash, created_at.
- **suggestions** gets the kind `done`.

All three have forced row-level security. GitHub and a calendar app come without a workspace, so there are
two small extra policies: with the right id or hash you see exactly that one row, to find out where it belongs.

## API routes
Those with `…` start with `/api/workspaces/:id`.

| Route | What |
|---|---|
| GET, POST, DELETE …/projects/:projectId/github | the connection, with its address and secret |
| GET …/tasks/:taskId/pull-requests | what is linked to a task |
| GET, POST, DELETE …/calendar | do I have a link, make one, remove it |
| POST …/projects/:projectId/transcripts | a recording becomes text |
| POST /api/hooks/github/:connectionId | GitHub calls this |
| GET /api/calendar/:token.ics | a calendar app reads this |
| GET /api/features | is email on? Asked before the login |

## Known limits
- **Nothing here has talked to the real GitHub, Brevo or Whisper yet.** The tests use made-up calls in the
  documented form, signed the same way.
- **The calendar address is in the log of Vercel**, because it is part of the web address. Our own log leaves it out.
- **A calendar app decides itself when it looks again.** Google may take many hours.
- **If our server secret changes**, all GitHub connections need their new secret.
- **"Today" in the calendar is the day in UTC**, because a calendar app does not say where you are.

## Done when
- [x] GitHub, calendar, email and recordings work in a real browser, also on a phone and in dark mode.
- [x] An accessibility checker (axe) finds nothing on the new screens.
- [x] The isolation tests and the SQL proof cover the three new tables.
- [x] Fake, old and repeated calls from GitHub change nothing.
- [ ] Tried once with the real GitHub, Brevo and Groq.
- [x] Live.

## Interview questions after this stage
1. How do you know that a webhook call really comes from GitHub, and why compare the raw bytes?
2. A webhook has no logged-in user. Whose rights does it have, and how does it get past row-level security?
3. What happens when "merged" arrives before "opened"?
