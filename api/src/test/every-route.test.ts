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

beforeAll(async () => {
  [sara, lee, tom] = await Promise.all([signUp('Sara'), signUp('Lee'), signUp('Tom')]);
  workspace = await create(sara, 'Private');
  await addMember(workspace, sara, lee, 'member');
  const url = `/api/workspaces/${workspace.id}/invites`;
  const invite = { email: tom.email, role: 'member' };
  token = (await send('POST', url, sara.cookie, invite)).json().token;
  const project = { name: 'Launch', dueOn: null };
  const projects = `/api/workspaces/${workspace.id}/projects`;
  projectId = (await send('POST', projects, sara.cookie, project)).json().id;
  inviteId = (await send('GET', url, sara.cookie)).json()[0].id;
});
afterAll(closeAll);

// Valid input for each route inside a workspace.
const bodies: Record<string, object | undefined> = {
  'GET /api/workspaces/:id': undefined,
  'PATCH /api/workspaces/:id': { name: 'Changed' },
  'PUT /api/workspaces/:id/logo': { logo: null },
  'DELETE /api/workspaces/:id': { confirmName: 'Private' },
  'GET /api/workspaces/:id/members': undefined,
  'PATCH /api/workspaces/:id/members/:userId': { role: 'admin' },
  'DELETE /api/workspaces/:id/members/:userId': undefined,
  'GET /api/workspaces/:id/invites': undefined,
  'POST /api/workspaces/:id/invites': { email: 'new@test.invalid', role: 'member' },
  'DELETE /api/workspaces/:id/invites/:inviteId': undefined,
  'GET /api/workspaces/:id/projects': undefined,
  'POST /api/workspaces/:id/projects': { name: 'New', dueOn: '2030-01-31' },
  'PATCH /api/workspaces/:id/projects/:projectId': { name: 'Changed' },
  'PUT /api/workspaces/:id/projects/:projectId/image': { image: null },
  'DELETE /api/workspaces/:id/projects/:projectId': undefined,
  'GET /api/workspaces/:id/audit': undefined,
};
const names = Object.keys(bodies);

function call(name: string, person?: Person) {
  const [method, path] = name.split(' ') as [Method, string];
  const url = path
    .replace(':id', workspace.id)
    .replace(':userId', lee.id)
    .replace(':inviteId', inviteId)
    .replace(':projectId', projectId);
  return send(method, url, person?.cookie, bodies[name]);
}

/** Everything saved in the workspace, to see whether anything changed. */
async function snapshot() {
  const tables = ['workspaces', 'workspace_members', 'invites', 'projects', 'audit_log'];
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
