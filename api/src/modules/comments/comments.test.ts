import type { AuditPage, Comment, Task, Workspace } from '@driftline/shared';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import {
  addMember,
  closeAll,
  create,
  createProject,
  send,
  signUp,
  type Person,
} from '../../test/http.js';

let sara: Person; // owner
let ann: Person; // admin
let lee: Person; // member
let kim: Person; // member
let workspace: Workspace;
let task: Task;

beforeAll(async () => {
  [sara, ann, lee, kim] = await Promise.all([
    signUp('Sara'),
    signUp('Ann'),
    signUp('Lee'),
    signUp('Kim'),
  ]);
  workspace = await create(sara, 'Talk');
  await addMember(workspace, sara, ann, 'admin');
  await addMember(workspace, sara, lee, 'member');
  await addMember(workspace, sara, kim, 'member');
});
beforeEach(async () => {
  task = await (await createProject(workspace, sara)).addTask('Order tiles');
});
afterAll(closeAll);

const commentsUrl = () => `/api/workspaces/${workspace.id}/tasks/${task.id}/comments`;
const commentUrl = (id: string) => `/api/workspaces/${workspace.id}/comments/${id}`;

async function list(): Promise<Comment[]> {
  return (await send('GET', commentsUrl(), kim.cookie)).json();
}

async function add(body: string) {
  expect((await send('POST', commentsUrl(), lee.cookie, { body })).statusCode).toBe(204);
  return (await list()).at(-1)!;
}

it('shows comments from old to new, with who wrote them', async () => {
  await add('First');
  await add('  Second  ');
  expect(await list()).toMatchObject([
    { body: 'First', authorId: lee.id, authorName: 'Lee', editedAt: null },
    { body: 'Second' },
  ]);
});

it('lets only the author change the words, not even an owner', async () => {
  const { id } = await add('Tiles are late');
  for (const person of [sara, ann, kim]) {
    const response = await send('PATCH', commentUrl(id), person.cookie, { body: 'All fine' });
    expect(response.statusCode).toBe(403);
  }
  const mine = await send('PATCH', commentUrl(id), lee.cookie, { body: 'Tiles are here' });
  expect(mine.statusCode).toBe(204);
  expect(await list()).toMatchObject([{ body: 'Tiles are here', editedAt: expect.any(String) }]);
});

it('lets the author, an admin and an owner delete it, but no other member', async () => {
  for (const [person, status] of [[kim, 403], [lee, 204], [ann, 204], [sara, 204]] as const) {
    const { id } = await add('Delete me');
    expect((await send('DELETE', commentUrl(id), person.cookie)).statusCode).toBe(status);
    expect((await list()).some((comment) => comment.id === id)).toBe(status === 403);
  }
});

it('is counted on the task and kept in its history', async () => {
  const { id } = await add('Hello');
  await add('Still here');
  await send('DELETE', commentUrl(id), lee.cookie);
  const url = `/api/workspaces/${workspace.id}/projects/${task.projectId}/tasks`;
  expect((await send('GET', url, lee.cookie)).json()).toMatchObject([{ commentCount: 1 }]);

  const audit = await send('GET', `/api/workspaces/${workspace.id}/audit`, sara.cookie);
  const page: AuditPage = audit.json();
  expect(page.entries.slice(0, 3)).toMatchObject([
    { action: 'comment.deleted', taskTitle: 'Order tiles', projectName: 'Launch' },
    { action: 'comment.created', taskTitle: 'Order tiles', projectName: 'Launch' },
    { action: 'comment.created', actorName: 'Lee' },
  ]);
});

it('is gone together with its task', async () => {
  const { id } = await add('Hello');
  await send('DELETE', `/api/workspaces/${workspace.id}/tasks/${task.id}`, lee.cookie);
  expect((await send('GET', commentsUrl(), lee.cookie)).statusCode).toBe(404);
  expect((await send('PATCH', commentUrl(id), lee.cookie, { body: 'x' })).statusCode).toBe(404);
});
