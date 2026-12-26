# Stage 2: Work

Status: done. Steps 3 to 6 were built together with Stage 3.

## What you can do at the end
Open a workspace, create a project with its own picture, add tasks, give them to people
with dates, drag them across a board, comment on them, and say "this task waits for that
one". This is the data that the risk engine (Stage 4) and the AI (Stage 5) will read.

## Scope
**In:** projects, tasks, a list and a board, comments, dependencies, project pictures.

**Not in:** live updates, chat and presence (Stage 3), calculating delays and
notifications (Stage 4), AI (Stage 5), file uploads, subtasks, labels, custom columns.

## Tables
Every table below has a `workspace_id`, row-level security, and the same two locks as
Stage 1.

**projects**: id, workspace_id, name, slug (unique in its workspace), image, due_on,
manager_id (the project manager, a member who may assign its tasks), next_task_number,
created_by, created_at, deleted_at.

**tasks**: id, workspace_id, project_id, number (1, 2, 3 in each project), title,
description, status (todo | in_progress | done), assignee_id, start_on, due_on, position
(its place in the column), created_by, created_at, updated_at, deleted_at.
A check refuses a due date before the start date.

**task_dependencies**: workspace_id, project_id, task_id, depends_on_id, created_by,
created_at. Primary key: workspace_id + task_id + depends_on_id. One row means "task_id waits for
depends_on_id". A check refuses a task that waits for itself.

**comments**: id, workspace_id, task_id, author_id, body, created_at, edited_at, deleted_at.

Dates are days without a time (`date`), so "due Friday" is Friday for everyone.
Deleting only sets `deleted_at`, as in Stage 1, so the audit history survives.

## The new isolation danger
Row-level security hides rows when you read or write them. But when Postgres checks a
foreign key, it looks past row-level security. With a normal link from `tasks.project_id`
to `projects.id`, a task in workspace A could point at a project in workspace B.

So each link carries the workspace too:

    (workspace_id, project_id)  ->  projects (workspace_id, id)
    (workspace_id, assignee_id) ->  workspace_members (workspace_id, user_id)
    (workspace_id, manager_id)  ->  workspace_members (workspace_id, user_id)

Now the database itself refuses a link into another workspace, and refuses to assign a
task to someone who is not a member. Dependencies also carry the project, so both tasks
are always in the same project.

## Rules
- **Cycles are refused.** If A waits for B, B cannot wait for A, also not through other
  tasks. The API locks the workspace, loads the project's links and follows them. Without
  the lock, two people adding opposite links at the same moment could make a cycle together.
- **Removing a member unassigns their tasks first**, in the same transaction, with an
  audit row for each. The database does not do it silently, because then nothing would
  be recorded.
- **An update sends only the changed fields**, so two people editing different fields of
  one task do not undo each other. For the same field, the last save wins.
- **Moving a card changes one row.** `position` is a number between its two neighbours.
  When there is no room left between them, that column is numbered again.
- **Every change locks the workspace row first.** So changes in one workspace take turns,
  and two of them can never wait for each other. Reading never waits.
- **Status changes only by moving.** A new status always needs a place in the new column,
  so the list, the panel and the board all use the same move route.
- **Deleting a task removes its links**, so nothing waits for a task you cannot see.
- **You can finish a task that still waits for another.** The app shows it, but does not
  block you. Real teams work around blockers.

## Who can do what

| Action | Owner | Admin | Member |
|---|---|---|---|
| See all projects and tasks in the workspace | yes | yes | yes |
| Create, rename or delete a project | yes | yes | no |
| Create, edit, move or delete a task, add a dependency | yes | yes | yes |
| Assign any task to anyone | yes | yes | only as project manager, in that project |
| Take a task nobody has, or give up your own | yes | yes | yes |
| Comment, and edit or delete your own comment | yes | yes | yes |
| Delete someone else's comment | yes | yes | no |

A role that an owner made can give a member more of these, see `docs/STAGE-1.md`.

Every member sees every project, which keeps the rules easy to understand. The brief also
says members approve AI suggestions "in projects they belong to". That needs no table of
project members any more: you can approve what you could do by hand, see `docs/STAGE-5.md`.

## API routes
All start with `/api/workspaces/:id` and pass the same checks as in Stage 1.

| Route | Who | What |
|---|---|---|
| GET, POST /projects | member, admin | list, create |
| PATCH, DELETE /projects/:projectId | admin | name, due date, project manager; soft delete |
| PUT /projects/:projectId/image | admin | change or remove the picture |
| GET, POST /projects/:projectId/tasks | member | all tasks with their links, create |
| GET /tasks?q= | member | find tasks in every project, by title or number, at most 8 |
| PATCH, DELETE /tasks/:taskId | member | change fields, assign (see above); soft delete |
| POST /tasks/:taskId/move | member | new column and place |
| POST /tasks/:taskId/dependencies | member | add a link |
| DELETE /tasks/:taskId/dependencies/:dependsOnId | member | remove it |
| GET, POST /tasks/:taskId/comments | member | list, add |
| PATCH, DELETE /comments/:commentId | author, or admin to delete | edit, delete |

`every-route.test.ts` fails when a new route is not in its list, so each of these is
tested for outsiders and for a failed audit row.

## Screens
- **Workspace home:** its projects. A workspace is a folder, so a project is a sheet of
  paper taken out of it, with its picture, due date and how many tasks are done. The
  sidebar shows projects under the open workspace.
- **Project:** one page with two views, List and Board, and a gliding switch like the
  theme switch.
- **Task panel:** opens at the side (full screen on phones) with every field, what it
  waits for, and comments. It has its own address (`?task=12`), so you can send someone
  the link.
- **Board:** three columns. Cards move with the mouse, touch and the keyboard, and there
  is a "Move to" menu for people who cannot drag.
- **Ctrl K** also finds the projects and tasks of the open workspace.
- Amber appears for the first time, on open tasks whose due date has passed.

## New library
dnd-kit for the board, as in the brief. It is free. There are two versions: the older
`@dnd-kit/core` (last release December 2024) and the newer `@dnd-kit/react` (still 0.x,
but maintained, with keyboard support built in). We use the newer one, at the exact
version 0.5.4. If it is ever dropped, only `BoardPage.tsx` and `TaskCard.tsx` use it.

## Build steps
Each step has its screens.
1. Tables, links that carry the workspace, RLS, isolation tests (done)
2. Projects: API, workspace home, pictures, sidebar, Ctrl K (done)
3. Tasks: API, list, task panel, how many are done on each project, and unassigning a removed member's tasks (done)
4. Board with drag and drop (done)
5. Dependencies and comments (done)
6. Polish and the browser test (done)

All tables come in step 1, so the live database needs only one update.

## Main risks

| Risk | What we do |
|---|---|
| A link points into another workspace | Links carry the workspace. Raw SQL tests try it on every link |
| Two people create a cycle together | Lock the workspace before checking. A test sends both at once |
| Two tasks get the same number | The project row hands out numbers, one change at a time |
| A drag fails to save | The card moves at once, and goes back with a message if the API says no |
| Big projects get slow | Tested with 1,000 tasks, see below |

## Done when
- [x] lint, type checks, tests and build pass
- [x] a user of workspace A gets 404 on every new route of workspace B
- [x] raw SQL cannot link a task, assignee, comment or dependency across workspaces
- [x] a cycle is refused, also when two requests arrive at once
- [x] removing a member unassigns their tasks and records it
- [x] every write has an audit row
- [x] the board works with mouse, touch and keyboard
- [x] Playwright: create a project and two tasks, link them, move one on the board
- [x] used by hand in a real browser: light, dark, mobile, keyboard

## With 1,000 tasks in one project
Measured on 26 December 2026 in a cloud session: production build, Chromium, and the
database on the same machine. On the live site the network comes on top.

| What | Middle value |
|---|---|
| API: read all 1,000 tasks with their links (290 KB) | 18 ms |
| API: move a task | 14 ms |
| Open the list, until the tasks show | 178 ms |
| Open the board, until the tasks show | 344 ms |
| Switch from the list to the board | 134 ms |
| Drag a card over the board | 17 ms a frame, and one pause of 111 ms |

The board first drew 100 cards in each column. Drawing 50, with a "Show more" button, cut
opening it from 788 ms to 344 ms.

## Interview questions after this stage
1. Row-level security was on. Why could a foreign key still point into another workspace?
2. How do you stop a dependency cycle when two people click at the same moment?
3. Why does moving a card update one row and not the whole column?
