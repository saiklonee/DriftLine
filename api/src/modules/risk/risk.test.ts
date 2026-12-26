import type { Project, Risk, Task, Workspace } from '@driftline/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  addMember,
  closeAll,
  create,
  createProject,
  send,
  signUp,
  type Person,
} from '../../test/http.js';
import { rawSql } from '../../test/raw-sql.js';

// The rules of the forecast are tested in shared/src/risk.test.ts. Here it is about
// reading the right tasks, and telling the right person.

// 6 January 2027 is a Wednesday.
const TODAY = '2027-01-06';

let sara: Person;
let lee: Person;
let workspace: Workspace;
let project: Project;
let addTask: (title: string) => Promise<Task>;

beforeAll(async () => {
  [sara, lee] = await Promise.all([signUp('Sara'), signUp('Lee')]);
});
beforeEach(async () => {
  workspace = await create(sara, 'Work');
  await addMember(workspace, sara, lee, 'member');
  ({ project, addTask } = await createProject(workspace, sara));
});
afterAll(closeAll);

const inWorkspace = (path: string) => `/api/workspaces/${workspace.id}${path}`;

async function risk(person: Person, today = TODAY): Promise<Risk> {
  const response = await send('GET', inWorkspace(`/risk?today=${today}`), person.cookie);
  expect(response.statusCode).toBe(200);
  return response.json();
}

async function change(task: Task, body: object) {
  const response = await send('PATCH', inWorkspace(`/tasks/${task.id}`), lee.cookie, body);
  expect(response.statusCode).toBe(204);
}

async function waitFor(task: Task, dependsOn: Task) {
  const body = { dependsOnId: dependsOn.id };
  await send('POST', inWorkspace(`/tasks/${task.id}/dependencies`), lee.cookie, body);
}

describe('the expected finish', () => {
  it('is saved with its history, and does not touch the plan', async () => {
    const task = await addTask('Film');
    await change(task, { dueOn: '2027-01-08' });
    await change(task, { expectedOn: '2027-01-13' });
    const tasks = await send('GET', inWorkspace(`/projects/${project.id}/tasks`), lee.cookie);
    expect(tasks.json()).toMatchObject([{ dueOn: '2027-01-08', expectedOn: '2027-01-13' }]);
    const audit = await send('GET', inWorkspace('/audit'), sara.cookie);
    expect(audit.json().entries[0]).toMatchObject({
      action: 'task.changed',
      actorName: 'Lee',
      before: { expectedOn: null },
      after: { expectedOn: '2027-01-13' },
    });
  });

  it('must be a real date', async () => {
    const task = await addTask('Film');
    const body = { expectedOn: '2027-02-30' };
    const response = await send('PATCH', inWorkspace(`/tasks/${task.id}`), lee.cookie, body);
    expect(response.statusCode).toBe(400);
  });
});

describe('the risk of a workspace', () => {
  it('follows a delay through the project, and tells the person at the end why', async () => {
    const film = await addTask('Film');
    const cut = await addTask('Cut');
    await change(film, { startOn: '2027-01-06', dueOn: '2027-01-08', expectedOn: '2027-01-13' });
    await change(cut, { startOn: '2027-01-11', dueOn: '2027-01-12', assigneeId: lee.id });
    await waitFor(cut, film);
    const url = inWorkspace(`/projects/${project.id}`);
    await send('PATCH', url, sara.cookie, { dueOn: '2027-01-12' });

    expect(await risk(lee)).toEqual({
      projects: [{ projectId: project.id, finishOn: '2027-01-15', daysLate: 3 }],
      myTasks: [
        {
          id: cut.id,
          projectId: project.id,
          number: 2,
          title: 'Cut',
          dueOn: '2027-01-12',
          daysLate: 3,
          because: { number: 1, title: 'Film' },
        },
      ],
    });
    // Sara sees the project, but has no task of her own.
    expect(await risk(sara)).toMatchObject({ projects: [{ daysLate: 3 }], myTasks: [] });

    // Film is done after all. Then nothing is late any more.
    const done = { status: 'done', afterId: null };
    await send('POST', inWorkspace(`/tasks/${film.id}/move`), lee.cookie, done);
    expect(await risk(lee)).toMatchObject({ projects: [{ daysLate: 0 }], myTasks: [] });
  });

  it('reminds you on the working day before, not earlier', async () => {
    const task = await addTask('Send');
    await change(task, { dueOn: '2027-01-11', assigneeId: lee.id }); // a Monday
    expect((await risk(lee, '2027-01-07')).myTasks).toEqual([]);
    const friday = await risk(lee, '2027-01-08');
    expect(friday.myTasks).toMatchObject([{ title: 'Send', daysLate: 0, because: null }]);
    const tuesday = await risk(lee, '2027-01-12');
    expect(tuesday.myTasks).toMatchObject([{ title: 'Send', daysLate: 1, because: null }]);
  });

  it('names the latest tasks first, and at most 30', async () => {
    await rawSql(
      { workspaceId: workspace.id },
      `INSERT INTO tasks (workspace_id, project_id, number, title, position, due_on, assignee_id, created_by)
       SELECT $1, $2, day, 'Task ' || day, day, date '2026-11-02' + day, $3, $3
       FROM generate_series(1, 40) AS day`,
      [workspace.id, project.id, lee.id],
    );
    const { myTasks } = await risk(lee);
    expect(myTasks).toHaveLength(30);
    expect(myTasks[0]).toMatchObject({ title: 'Task 1' });
    const days = myTasks.map((task) => task.daysLate);
    expect(days).toEqual(days.toSorted((one, other) => other - one));
  });

  it('leaves out what is done or deleted', async () => {
    const task = await addTask('Old');
    await change(task, { dueOn: '2027-01-04', assigneeId: lee.id });
    expect((await risk(lee)).myTasks).toHaveLength(1);
    await send('DELETE', inWorkspace(`/tasks/${task.id}`), lee.cookie);
    expect(await risk(lee)).toEqual({ projects: [], myTasks: [] });

    await change(await addTask('Other'), { dueOn: '2027-01-04', assigneeId: lee.id });
    await send('DELETE', inWorkspace(`/projects/${project.id}`), sara.cookie);
    expect(await risk(lee)).toEqual({ projects: [], myTasks: [] });
  });

  it('knows nothing about your other workspaces', async () => {
    const task = await addTask('Here');
    await change(task, { dueOn: '2027-01-04', assigneeId: lee.id });
    const other = await create(lee, 'Elsewhere');
    const url = `/api/workspaces/${other.id}/risk?today=${TODAY}`;
    expect((await send('GET', url, lee.cookie)).json()).toEqual({ projects: [], myTasks: [] });
  });

  it.each(['', '?today=', '?today=tomorrow'])('needs a day: "%s"', async (query) => {
    const response = await send('GET', inWorkspace(`/risk${query}`), lee.cookie);
    expect(response.statusCode).toBe(400);
  });
});
