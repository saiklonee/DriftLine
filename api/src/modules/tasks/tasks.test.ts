import type { FoundTask, Project, Task, TaskStatus, Workspace } from '@driftline/shared';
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
import { holdWorkspace, rawSql, waitUntilBlockedBy } from '../../test/raw-sql.js';

let sara: Person;
let lee: Person;
let workspace: Workspace;
let project: Project;
let addTask: (title: string, status?: TaskStatus) => Promise<Task>;

beforeAll(async () => {
  [sara, lee] = await Promise.all([signUp('Sara'), signUp('Lee')]);
  workspace = await create(sara, 'Work');
  await addMember(workspace, sara, lee, 'member');
});
beforeEach(async () => {
  ({ project, addTask } = await createProject(workspace, sara));
});
afterAll(closeAll);

const inWorkspace = (path: string) => `/api/workspaces/${workspace.id}${path}`;

async function list(): Promise<Task[]> {
  const response = await send('GET', inWorkspace(`/projects/${project.id}/tasks`), lee.cookie);
  expect(response.statusCode).toBe(200);
  return response.json();
}

async function find(task: Task) {
  return (await list()).find((item) => item.id === task.id)!;
}

/** The titles of one column, from top to bottom. */
async function column(status: TaskStatus) {
  return (await list()).filter((task) => task.status === status).map((task) => task.title);
}

async function history(task: Task) {
  const { rows } = await rawSql(
    { workspaceId: workspace.id },
    `SELECT action, before, after FROM audit_log WHERE entity_id = $1 ORDER BY seq`,
    [task.id],
  );
  return rows;
}

function change(task: Task, body: object, by = lee) {
  return send('PATCH', inWorkspace(`/tasks/${task.id}`), by.cookie, body);
}

function move(task: Task, status: TaskStatus, below: Task | null) {
  const body = { status, afterId: below?.id ?? null };
  return send('POST', inWorkspace(`/tasks/${task.id}/move`), lee.cookie, body);
}

describe('adding a task', () => {
  it('numbers them, puts new ones at the bottom, and records it', async () => {
    const first = await addTask('  Order tiles  ');
    await addTask('Paint');
    expect(await list()).toMatchObject([
      { number: 1, title: 'Order tiles', status: 'todo', assigneeId: null, waitsFor: [] },
      { number: 2, title: 'Paint' },
    ]);
    expect(await history(first)).toEqual([
      {
        action: 'task.created',
        before: null,
        after: { number: 1, title: 'Order tiles', status: 'todo' },
      },
    ]);
  });

  it('gives every task its own number when many arrive at once', async () => {
    const hold = await holdWorkspace(workspace.id);
    const adding = ['a', 'b', 'c', 'd', 'e'].map((title) => addTask(title));
    await waitUntilBlockedBy(hold.client, 5);
    await hold.release();
    const numbers = (await Promise.all(adding)).map((task) => task.number);
    expect(numbers.sort()).toEqual([1, 2, 3, 4, 5]);
  });

  it('needs a title and a project that still exists', async () => {
    const url = inWorkspace(`/projects/${project.id}/tasks`);
    const empty = await send('POST', url, sara.cookie, { title: '  ', status: 'todo' });
    expect([empty.statusCode, empty.json().message]).toEqual([400, 'Enter a title.']);

    const task = await addTask('Left behind');
    await send('DELETE', inWorkspace(`/projects/${project.id}`), sara.cookie);
    const late = await send('POST', url, sara.cookie, { title: 'Late', status: 'todo' });
    expect([late.statusCode, late.json().message]).toEqual([404, 'Project not found.']);
    expect((await send('GET', url, sara.cookie)).statusCode).toBe(404);
    expect((await change(task, { title: 'Late' })).statusCode).toBe(404);
  });

  it('is counted on the project', async () => {
    await addTask('One');
    await addTask('Two', 'done');
    const projects: Project[] = (await send('GET', inWorkspace('/projects'), lee.cookie)).json();
    const mine = projects.find((item) => item.id === project.id);
    expect(mine).toMatchObject({ taskCount: 2, doneCount: 1 });
  });
});

describe('changing a task', () => {
  it('saves only the fields that are really different', async () => {
    const task = await addTask('Order tiles');
    const body = { title: 'Order tiles', assigneeId: lee.id, dueOn: '2030-05-01' };
    expect((await change(task, body)).statusCode).toBe(204);
    expect((await change(task, body)).statusCode).toBe(204);
    expect(await find(task)).toMatchObject({ assigneeId: lee.id, dueOn: '2030-05-01' });
    expect((await history(task)).slice(1)).toEqual([
      {
        action: 'task.changed',
        before: { assigneeId: null, assignee: null, dueOn: null },
        after: { assigneeId: lee.id, assignee: 'Lee', dueOn: '2030-05-01' },
      },
    ]);
  });

  it('keeps both changes when two people edit different fields', async () => {
    const task = await addTask('Order tiles');
    await Promise.all([
      change(task, { title: 'Order the tiles' }),
      change(task, { description: 'White ones' }),
    ]);
    expect(await find(task)).toMatchObject({ title: 'Order the tiles', description: 'White ones' });
  });

  it('refuses a due date before a start date that was saved earlier', async () => {
    const task = await addTask('Order tiles');
    await change(task, { startOn: '2030-05-10' });
    const response = await change(task, { dueOn: '2030-05-09' });
    expect(response.statusCode).toBe(400);
    expect(response.json().message).toBe('The due date is before the start date.');
  });

  it('cannot be given to someone outside the workspace', async () => {
    const task = await addTask('Order tiles');
    const tom = await signUp('Tom');
    const response = await change(task, { assigneeId: tom.id }, sara);
    expect(response.statusCode).toBe(400);
    expect(response.json().message).toBe('This person is not in the workspace.');
  });
});

describe('assigning a task', () => {
  const setManager = (managerId: string | null) =>
    send('PATCH', inWorkspace(`/projects/${project.id}`), sara.cookie, { managerId });

  it('lets a member take a free task and give it up, and nothing else', async () => {
    const task = await addTask('Order tiles');
    const refused = await change(task, { assigneeId: sara.id, title: 'For Sara' });
    expect(refused.statusCode).toBe(403);
    expect(refused.json().message).toMatch(/^You cannot assign the tasks of this project to others/);
    expect(await find(task)).toMatchObject({ assigneeId: null, title: 'Order tiles' });

    expect((await change(task, { assigneeId: lee.id })).statusCode).toBe(204);
    expect((await change(task, { assigneeId: null })).statusCode).toBe(204);

    // Sara's task is not for Lee to take. Changing its title is still fine.
    await change(task, { assigneeId: sara.id }, sara);
    expect((await change(task, { assigneeId: lee.id })).statusCode).toBe(403);
    expect((await change(task, { assigneeId: null })).statusCode).toBe(403);
    expect((await change(task, { title: 'Order blue tiles' })).statusCode).toBe(204);
    expect(await find(task)).toMatchObject({ assigneeId: sara.id, title: 'Order blue tiles' });
  });

  it('lets a project manager give it to anyone, but only in that project', async () => {
    const elsewhere = await (await createProject(workspace, sara, 'Other')).addTask('Not yours');
    const task = await addTask('Order tiles');
    expect((await setManager(lee.id)).statusCode).toBe(204);
    expect((await change(task, { assigneeId: sara.id })).statusCode).toBe(204);
    expect((await change(elsewhere, { assigneeId: sara.id })).statusCode).toBe(403);

    expect((await setManager(null)).statusCode).toBe(204);
    expect((await change(task, { assigneeId: null })).statusCode).toBe(403);
  });
});

describe('moving a task', () => {
  it('goes to the top, between two others and to the bottom', async () => {
    const [a, b, c] = [await addTask('a'), await addTask('b'), await addTask('c')];
    expect((await move(c, 'todo', null)).statusCode).toBe(204);
    expect(await column('todo')).toEqual(['c', 'a', 'b']);
    await move(c, 'todo', a);
    expect(await column('todo')).toEqual(['a', 'c', 'b']);
    await move(a, 'todo', b);
    expect(await column('todo')).toEqual(['c', 'b', 'a']);
    await move(b, 'done', null);
    expect(await column('done')).toEqual(['b']);
    expect((await history(b)).at(-1)).toMatchObject({
      action: 'task.moved',
      before: { status: 'todo' },
      after: { status: 'done' },
    });
  });

  it('records nothing when it is already there', async () => {
    const [a, b] = [await addTask('a'), await addTask('b')];
    await move(b, 'todo', a);
    expect(await history(b)).toHaveLength(1);
  });

  it('numbers the column again when there is no room, and keeps the order', async () => {
    const [a, , c] = [await addTask('a'), await addTask('b'), await addTask('c')];
    // The two smallest neighbours a computer can store.
    await rawSql(
      { workspaceId: workspace.id },
      `UPDATE tasks SET position = CASE title WHEN 'a' THEN 1 WHEN 'b' THEN 1 + 2.3e-16::float8 END
       WHERE project_id = $1 AND title IN ('a', 'b')`,
      [project.id],
    );
    await move(c, 'todo', a);
    expect(await column('todo')).toEqual(['a', 'c', 'b']);
    const { rows } = await rawSql(
      { workspaceId: workspace.id },
      'SELECT position FROM tasks WHERE project_id = $1 ORDER BY position',
      [project.id],
    );
    expect(rows.map((row) => row.position)).toEqual([1, 2, 3]);
  });

  it('says so when the card above has just left the column', async () => {
    const [a, b] = [await addTask('a'), await addTask('b')];
    await move(a, 'done', null);
    const response = await move(b, 'todo', a);
    expect(response.statusCode).toBe(409);
    expect(response.json().message).toBe('Someone just changed this column. Try again.');
  });
});

describe('what a task waits for', () => {
  const link = (task: Task, dependsOn: Task) =>
    send('POST', inWorkspace(`/tasks/${task.id}/dependencies`), lee.cookie, {
      dependsOnId: dependsOn.id,
    });
  const unlink = (task: Task, dependsOn: Task) =>
    send('DELETE', inWorkspace(`/tasks/${task.id}/dependencies/${dependsOn.id}`), lee.cookie);

  it('is added once, shown, recorded, and removed', async () => {
    const [tiles, floor] = [await addTask('Order tiles'), await addTask('Lay floor')];
    expect((await link(floor, tiles)).statusCode).toBe(204);
    expect((await link(floor, tiles)).statusCode).toBe(204);
    expect((await find(floor)).waitsFor).toEqual([tiles.id]);
    expect((await unlink(floor, tiles)).statusCode).toBe(204);
    expect((await unlink(floor, tiles)).statusCode).toBe(404);
    expect((await find(floor)).waitsFor).toEqual([]);
    expect((await history(floor)).slice(1)).toEqual([
      {
        action: 'task.dependency_added',
        before: null,
        after: { dependsOnId: tiles.id, title: 'Order tiles' },
      },
      {
        action: 'task.dependency_removed',
        before: { dependsOnId: tiles.id, title: 'Order tiles' },
        after: null,
      },
    ]);
  });

  it('cannot go in a circle, also not through other tasks', async () => {
    const [a, b, c] = [await addTask('a'), await addTask('b'), await addTask('c')];
    await link(b, a);
    await link(c, b);
    for (const [task, dependsOn] of [[a, a], [a, b], [a, c]] as const) {
      expect((await link(task, dependsOn)).statusCode).toBe(409);
    }
    expect((await link(c, a)).statusCode).toBe(204);
  });

  it('cannot go in a circle when two opposite links arrive at the same moment', async () => {
    const [a, b] = [await addTask('a'), await addTask('b')];
    const hold = await holdWorkspace(workspace.id);
    const both = [link(a, b), link(b, a)];
    await waitUntilBlockedBy(hold.client, 2);
    await hold.release();
    const statuses = (await Promise.all(both)).map((response) => response.statusCode);
    expect(statuses.sort()).toEqual([204, 409]);
  });

  it('stays inside one project', async () => {
    const task = await addTask('Here');
    const other = await createProject(workspace, sara, 'Other');
    const response = await link(task, await other.addTask('There'));
    expect(response.statusCode).toBe(400);
    expect(response.json().message).toBe('Both tasks must be in the same project.');
  });

  it('ends when that task is deleted', async () => {
    const [a, b, c] = [await addTask('a'), await addTask('b'), await addTask('c')];
    await link(b, a);
    await link(c, b);
    expect((await send('DELETE', inWorkspace(`/tasks/${b.id}`), lee.cookie)).statusCode).toBe(204);
    expect((await list()).map((task) => [task.title, task.waitsFor])).toEqual([
      ['a', []],
      ['c', []],
    ]);
    expect((await link(a, c)).statusCode).toBe(204);
    expect((await history(b)).at(-1).before.links).toHaveLength(2);
  });
});

describe('finding tasks', () => {
  async function search(text: string, person = lee): Promise<FoundTask[]> {
    const url = inWorkspace(`/tasks?q=${encodeURIComponent(text)}`);
    return (await send('GET', url, person.cookie)).json();
  }

  it('finds a part of the title or the number, with open tasks first', async () => {
    await addTask('Zebra sign', 'done');
    const open = await addTask('Paint the zebra');
    expect((await search('ZEBRA')).map((task) => task.title)).toEqual([
      'Paint the zebra',
      'Zebra sign',
    ]);
    expect((await search('#2')).map((task) => task.id)).toContain(open.id);
  });

  it('treats % and _ as normal characters', async () => {
    await addTask('Sell 90% of tickets');
    await addTask('Sell 90 tickets');
    expect((await search('90%')).map((task) => task.title)).toEqual(['Sell 90% of tickets']);
    expect(await search('S_ll')).toEqual([]);
  });

  it('skips deleted tasks and deleted projects', async () => {
    const gone = await addTask('Quokka one');
    await addTask('Quokka two');
    await send('DELETE', inWorkspace(`/tasks/${gone.id}`), sara.cookie);
    expect(await search('quokka')).toHaveLength(1);
    await send('DELETE', inWorkspace(`/projects/${project.id}`), sara.cookie);
    expect(await search('quokka')).toEqual([]);
  });
});

it('gives back the tasks of someone who is removed, and records each one', async () => {
  const kim = await signUp('Kim');
  await addMember(workspace, sara, kim, 'member');
  const [mine, deleted, other] = [await addTask('a'), await addTask('b'), await addTask('c')];
  await change(mine, { assigneeId: kim.id }, sara);
  await change(deleted, { assigneeId: kim.id }, sara);
  await change(other, { assigneeId: lee.id });
  await send('DELETE', inWorkspace(`/tasks/${deleted.id}`), sara.cookie);

  const removed = await send('DELETE', inWorkspace(`/members/${kim.id}`), sara.cookie);
  expect(removed.statusCode).toBe(204);
  expect((await list()).map((task) => task.assigneeId)).toEqual([null, lee.id]);
  for (const task of [mine, deleted]) {
    expect((await history(task)).at(-1)).toEqual({
      action: 'task.changed',
      before: { assigneeId: kim.id, assignee: 'Kim' },
      after: { assigneeId: null, assignee: null },
    });
  }
});
