import { randomUUID } from 'node:crypto';
import type { Workspace } from '@driftline/shared';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as audit from '../audit.js';
import {
  addMember,
  closeAll,
  create,
  routes,
  send,
  signUp,
  type Method,
  type Person,
} from './http.js';
import { rawSql } from './raw-sql.js';

// Two promises about every route at once. A new route that is missing from the
// list below makes the first test fail, so it cannot be forgotten.

let sara: Person;
let lee: Person;
let tom: Person;
let workspace: Workspace;
let inviteId: string;
let token: string;
let projectId: string;
let taskId: string;
let dependsOnId: string;
let otherId: string;
let roleId: string;
let commentId: string;
const messageId = randomUUID();

beforeAll(async () => {
  [sara, lee, tom] = await Promise.all([signUp('Sara'), signUp('Lee'), signUp('Tom')]);
  workspace = await create(sara, 'Private');
  await addMember(workspace, sara, lee, 'member');
  const url = `/api/workspaces/${workspace.id}/invites`;
  const invite = { email: tom.email, role: 'member' };
  token = (await send('POST', url, sara.cookie, invite)).json().token;
  const role = { name: 'Lead', powers: ['tasks.assign'] };
  const roles = `/api/workspaces/${workspace.id}/roles`;
  roleId = (await send('POST', roles, sara.cookie, role)).json().id;
  const project = { name: 'Launch', dueOn: null };
  const projects = `/api/workspaces/${workspace.id}/projects`;
  projectId = (await send('POST', projects, sara.cookie, project)).json().id;
  inviteId = (await send('GET', url, sara.cookie)).json()[0].id;

  const tasks = `${projects}/${projectId}/tasks`;
  const addTask = async (title: string) =>
    (await send('POST', tasks, sara.cookie, { title, status: 'todo' })).json().id;
  taskId = await addTask('Second');
  dependsOnId = await addTask('First');
  // A second link, so that removing one and adding one are both real changes.
  otherId = await addTask('Other');
  const task = `/api/workspaces/${workspace.id}/tasks/${taskId}`;
  await send('POST', `${task}/dependencies`, sara.cookie, { dependsOnId });
  await send('POST', `${task}/comments`, sara.cookie, { body: 'Hello' });
  commentId = (await send('GET', `${task}/comments`, sara.cookie)).json()[0].id;
  const message = { id: messageId, body: 'Hello' };
  await send('POST', `${projects}/${projectId}/messages`, sara.cookie, message);
});
afterAll(closeAll);

// Valid input for each route inside a workspace. A function runs when it is needed,
// because the ids do not exist yet.
const bodies: Record<string, object | (() => object) | undefined> = {
  'GET /api/workspaces/:id': undefined,
  'PATCH /api/workspaces/:id': { name: 'Changed' },
  'PUT /api/workspaces/:id/logo': { logo: null },
  'DELETE /api/workspaces/:id': { confirmName: 'Private' },
  'GET /api/workspaces/:id/members': undefined,
  'PATCH /api/workspaces/:id/members/:userId': { role: 'admin' },
  'PUT /api/workspaces/:id/members/:userId/job-title': { jobTitle: 'Developer' },
  'DELETE /api/workspaces/:id/members/:userId': undefined,
  'GET /api/workspaces/:id/invites': undefined,
  'POST /api/workspaces/:id/invites': { email: 'new@test.invalid', role: 'member' },
  'DELETE /api/workspaces/:id/invites/:inviteId': undefined,
  'GET /api/workspaces/:id/roles': undefined,
  'POST /api/workspaces/:id/roles': { name: 'New', powers: [] },
  'PUT /api/workspaces/:id/roles/:roleId': { name: 'Changed', powers: ['audit.read'] },
  'DELETE /api/workspaces/:id/roles/:roleId': undefined,
  'GET /api/workspaces/:id/projects': undefined,
  'POST /api/workspaces/:id/projects': { name: 'New', dueOn: '2030-01-31' },
  'PATCH /api/workspaces/:id/projects/:projectId': { name: 'Changed' },
  'PUT /api/workspaces/:id/projects/:projectId/image': { image: null },
  'DELETE /api/workspaces/:id/projects/:projectId': undefined,
  'GET /api/workspaces/:id/tasks': undefined,
  'GET /api/workspaces/:id/projects/:projectId/tasks': undefined,
  'POST /api/workspaces/:id/projects/:projectId/tasks': { title: 'New', status: 'todo' },
  'PATCH /api/workspaces/:id/tasks/:taskId': { title: 'Changed' },
  'POST /api/workspaces/:id/tasks/:taskId/move': { status: 'done', afterId: null },
  'DELETE /api/workspaces/:id/tasks/:taskId': undefined,
  'POST /api/workspaces/:id/tasks/:taskId/dependencies': () => ({ dependsOnId: otherId }),
  'DELETE /api/workspaces/:id/tasks/:taskId/dependencies/:dependsOnId': undefined,
  'GET /api/workspaces/:id/tasks/:taskId/comments': undefined,
  'POST /api/workspaces/:id/tasks/:taskId/comments': { body: 'New' },
  'PATCH /api/workspaces/:id/comments/:commentId': { body: 'Changed' },
  'DELETE /api/workspaces/:id/comments/:commentId': undefined,
  'GET /api/workspaces/:id/projects/:projectId/messages': undefined,
  'POST /api/workspaces/:id/projects/:projectId/messages': { id: randomUUID(), body: '@Lee New' },
  'GET /api/workspaces/:id/mentions': undefined,
  'DELETE /api/workspaces/:id/messages/:messageId': undefined,
  'GET /api/workspaces/:id/risk': undefined,
  'GET /api/workspaces/:id/audit': undefined,
  'GET /api/workspaces/:id/live': undefined,
};
const names = Object.keys(bodies);

// Valid input that belongs in the address.
const queries: Record<string, string> = {
  'GET /api/workspaces/:id/tasks': '?q=first',
  'GET /api/workspaces/:id/risk': '?today=2027-01-06',
  'GET /api/workspaces/:id/live': '?after=0',
};

function call(name: string, person?: Person) {
  const [method, path] = name.split(' ') as [Method, string];
  const url = path
    .replace(':id', workspace.id)
    .replace(':userId', lee.id)
    .replace(':inviteId', inviteId)
    .replace(':roleId', roleId)
    .replace(':projectId', projectId)
    .replace(':taskId', taskId)
    .replace(':dependsOnId', dependsOnId)
    .replace(':commentId', commentId)
    .replace(':messageId', messageId);
  const body = bodies[name];
  return send(method, url + (queries[name] ?? ''), person?.cookie, typeof body === 'function' ? body() : body);
}

/** Everything saved in the workspace, to see whether anything changed. */
async function snapshot() {
  const tables = [
    'workspaces',
    'workspace_members',
    'invites',
    'projects',
    'tasks',
    'task_dependencies',
    'comments',
    'messages',
    'message_mentions',
    'custom_roles',
    'audit_log',
  ];
  const read = (table: string) => rawSql({ workspaceId: workspace.id }, `SELECT * FROM ${table}`);
  return (await Promise.all(tables.map(read))).map((result) => result.rows);
}

it('knows every route inside a workspace', () => {
  const inside = routes.filter((name) => name.includes('/:id') && !name.startsWith('HEAD'));
  expect(inside.sort()).toEqual([...names].sort());
});

describe('someone from outside', () => {
  it.each(names)('gets 404, or 401 when logged out: %s', async (name) => {
    const before = await snapshot();
    const outsider = await call(name, tom);
    expect([outsider.statusCode, outsider.json()]).toEqual([
      404,
      { message: 'Workspace not found.' },
    ]);
    expect((await call(name)).statusCode).toBe(401);
    expect(await snapshot()).toEqual(before);
  });
});

describe('a change whose audit row cannot be saved', () => {
  const changes = names.filter((name) => !name.startsWith('GET'));

  async function expectUndone(change: () => ReturnType<typeof send>) {
    const before = await snapshot();
    const writeAudit = vi.spyOn(audit, 'writeAudit').mockRejectedValue(new Error('No audit row'));
    const response = await change();
    expect(writeAudit).toHaveBeenCalledOnce();
    writeAudit.mockRestore();
    expect(response.statusCode).toBe(500);
    expect(await snapshot()).toEqual(before);
  }

  it.each(changes)('is undone: %s', async (name) => {
    await expectUndone(() => call(name, sara));
  });

  it('is undone: accepting an invite', async () => {
    await expectUndone(() => send('POST', '/api/invites/accept', tom.cookie, { token }));
  });

  it('is undone: creating a workspace', async () => {
    await expectUndone(() => send('POST', '/api/workspaces', sara.cookie, { name: 'New' }));
    const list = (await send('GET', '/api/workspaces', sara.cookie)).json();
    expect(list.map((item: Workspace) => item.name)).toEqual(['Private']);
  });
});
