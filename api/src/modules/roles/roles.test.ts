import type { CustomRole, Member, Power, Workspace } from '@driftline/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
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

let sara: Person;
let lee: Person;
let tom: Person;
let ann: Person;

beforeAll(async () => {
  [sara, lee, tom, ann] = await Promise.all([
    signUp('Sara'),
    signUp('Lee'),
    signUp('Tom'),
    signUp('Ann'),
  ]);
});
afterAll(closeAll);

/** Sara is the owner, Tom an admin, Lee a member. */
async function team() {
  const workspace = await create(sara, 'Team');
  await addMember(workspace, sara, tom, 'admin');
  await addMember(workspace, sara, lee, 'member');
  return workspace;
}

const rolesUrl = (workspace: Workspace) => `/api/workspaces/${workspace.id}/roles`;

async function makeRole(workspace: Workspace, name: string, ...powers: Power[]) {
  const response = await send('POST', rolesUrl(workspace), sara.cookie, { name, powers });
  expect(response.statusCode).toBe(201);
  return response.json() as CustomRole;
}

function give(workspace: Workspace, by: Person, person: Person, customRoleId: string | null) {
  const url = `/api/workspaces/${workspace.id}/members/${person.id}`;
  return send('PATCH', url, by.cookie, { role: 'member', customRoleId });
}

function invite(workspace: Workspace, by: Person, body: object) {
  const url = `/api/workspaces/${workspace.id}/invites`;
  return send('POST', url, by.cookie, { email: ann.email, ...body });
}

async function accessOf(workspace: Workspace, person: Person) {
  const response = await send('GET', `/api/workspaces/${workspace.id}/members`, sara.cookie);
  const members: Member[] = response.json();
  const { role, customRole } = members.find((member) => member.userId === person.id)!;
  return { role, customRole: customRole?.name ?? null };
}

async function audits(workspace: Workspace) {
  const { rows } = await rawSql(
    { workspaceId: workspace.id },
    'SELECT action, entity_id, before, after FROM audit_log ORDER BY seq',
  );
  return rows;
}

describe('making roles', () => {
  it('is for owners only, but everyone can read them', async () => {
    const workspace = await team();
    const role = await makeRole(workspace, 'Team lead', 'tasks.assign');
    const url = `${rolesUrl(workspace)}/${role.id}`;
    for (const person of [tom, lee]) {
      const body = { name: 'Mine', powers: [] };
      expect((await send('POST', rolesUrl(workspace), person.cookie, body)).statusCode).toBe(403);
      expect((await send('PUT', url, person.cookie, body)).statusCode).toBe(403);
      expect((await send('DELETE', url, person.cookie)).statusCode).toBe(403);
      expect((await send('GET', rolesUrl(workspace), person.cookie)).json()).toEqual([role]);
    }
  });

  it('keeps the powers in one order, without repeats, and in the history', async () => {
    const workspace = await team();
    const role = await makeRole(workspace, ' Lead ', 'audit.read', 'tasks.assign', 'audit.read');
    expect(role).toMatchObject({ name: 'Lead', powers: ['tasks.assign', 'audit.read'] });
    expect((await audits(workspace)).at(-1)).toEqual({
      action: 'role.created',
      entity_id: role.id,
      before: null,
      after: { name: 'Lead', powers: ['tasks.assign', 'audit.read'] },
    });
  });

  it.each(['members.manage', 'roles.manage', 'workspace.delete', 'anything'])(
    'refuses the power %s',
    async (power) => {
      const workspace = await create(sara, 'Team');
      const body = { name: 'Boss', powers: [power] };
      expect((await send('POST', rolesUrl(workspace), sara.cookie, body)).statusCode).toBe(400);
    },
  );

  it('refuses a name that is taken, also by a built-in role', async () => {
    const workspace = await team();
    const lead = await makeRole(workspace, 'Team lead');
    const other = await makeRole(workspace, 'Design lead');
    const put = (role: CustomRole, name: string) =>
      send('PUT', `${rolesUrl(workspace)}/${role.id}`, sara.cookie, { name, powers: [] });
    for (const name of ['team LEAD', 'Owner', 'admin']) {
      const body = { name, powers: [] };
      expect((await send('POST', rolesUrl(workspace), sara.cookie, body)).statusCode).toBe(409);
      expect((await put(other, name)).statusCode).toBe(409);
    }
    // Its own name is not taken.
    expect((await put(lead, 'Team Lead')).statusCode).toBe(204);
  });

  it('saves nothing when nothing is different', async () => {
    const workspace = await team();
    const role = await makeRole(workspace, 'Lead', 'audit.read');
    const before = await audits(workspace);
    const body = { name: 'Lead', powers: ['audit.read'] };
    const url = `${rolesUrl(workspace)}/${role.id}`;
    expect((await send('PUT', url, sara.cookie, body)).statusCode).toBe(204);
    expect(await audits(workspace)).toEqual(before);
  });
});

describe('what a role allows', () => {
  /** Each power, and one request that needs it. */
  const uses: [Power, (workspace: Workspace) => Promise<number>][] = [
    [
      'projects.manage',
      async ({ id }) =>
        (await send('POST', `/api/workspaces/${id}/projects`, lee.cookie, { name: 'X', dueOn: null }))
          .statusCode,
    ],
    [
      'invites.manage',
      async ({ id }) => (await send('GET', `/api/workspaces/${id}/invites`, lee.cookie)).statusCode,
    ],
    [
      'audit.read',
      async ({ id }) => (await send('GET', `/api/workspaces/${id}/audit`, lee.cookie)).statusCode,
    ],
    [
      'tasks.assign',
      async (workspace) => {
        const task = await (await createProject(workspace, sara)).addTask('A task');
        const url = `/api/workspaces/${workspace.id}/tasks/${task.id}`;
        return (await send('PATCH', url, lee.cookie, { assigneeId: tom.id })).statusCode;
      },
    ],
    [
      'discussion.moderate',
      async (workspace) => {
        const task = await (await createProject(workspace, sara)).addTask('A task');
        const url = `/api/workspaces/${workspace.id}`;
        await send('POST', `${url}/tasks/${task.id}/comments`, sara.cookie, { body: 'Hello' });
        const comments = await send('GET', `${url}/tasks/${task.id}/comments`, sara.cookie);
        const comment = comments.json()[0].id;
        return (await send('DELETE', `${url}/comments/${comment}`, lee.cookie)).statusCode;
      },
    ],
  ];

  it.each(uses)('%s works from the next request, and stops when it is taken away', async (power, use) => {
    const workspace = await team();
    expect(await use(workspace)).toBe(403);
    const role = await makeRole(workspace, 'Lead', power);
    expect((await give(workspace, sara, lee, role.id)).statusCode).toBe(204);
    expect(await use(workspace)).toBeLessThan(300);

    const url = `${rolesUrl(workspace)}/${role.id}`;
    await send('PUT', url, sara.cookie, { name: 'Lead', powers: [] });
    expect(await use(workspace)).toBe(403);
  });

  it('never includes changing people', async () => {
    const workspace = await team();
    const role = await makeRole(workspace, 'Lead', 'projects.manage', 'invites.manage');
    await give(workspace, sara, lee, role.id);
    expect((await give(workspace, lee, lee, null)).statusCode).toBe(403);
    const url = `/api/workspaces/${workspace.id}/members/${tom.id}`;
    expect((await send('DELETE', url, lee.cookie)).statusCode).toBe(403);
  });
});

describe('giving a role', () => {
  it('works for an admin, and is told in the history', async () => {
    const workspace = await team();
    const role = await makeRole(workspace, 'Team lead', 'tasks.assign');
    expect((await give(workspace, tom, lee, role.id)).statusCode).toBe(204);
    expect(await accessOf(workspace, lee)).toEqual({ role: 'member', customRole: 'Team lead' });
    expect((await audits(workspace)).at(-1)).toMatchObject({
      action: 'member.role_changed',
      before: { role: 'member' },
      after: { role: 'member', customRole: 'Team lead' },
    });
    // The person sees it in their own list of workspaces, with what it allows.
    const mine: Workspace[] = (await send('GET', '/api/workspaces', lee.cookie)).json();
    expect(mine.find(({ id }) => id === workspace.id)!.customRole).toEqual(role);
  });

  it('refuses a role of another workspace, and a custom role for an admin', async () => {
    const [workspace, other] = [await team(), await create(sara, 'Other')];
    const foreign = await makeRole(other, 'Foreign');
    expect((await give(workspace, sara, lee, foreign.id)).statusCode).toBe(404);
    const role = await makeRole(workspace, 'Lead');
    const url = `/api/workspaces/${workspace.id}/members/${lee.id}`;
    const body = { role: 'admin', customRoleId: role.id };
    expect((await send('PATCH', url, sara.cookie, body)).statusCode).toBe(400);
  });
});

describe('inviting with a role', () => {
  it('shows the role on the invite and gives it on joining', async () => {
    const workspace = await team();
    const role = await makeRole(workspace, 'Design lead', 'tasks.assign');
    const sent = await invite(workspace, tom, { role: 'member', customRoleId: role.id });
    const { token } = sent.json();
    const preview = await send('POST', '/api/invites/preview', '', { token });
    expect(preview.json()).toMatchObject({ role: 'member', customRole: role });
    const joined = await send('POST', '/api/invites/accept', ann.cookie, { token });
    expect(joined.json()).toMatchObject({ role: 'member', customRole: role });
    expect(await accessOf(workspace, ann)).toEqual({ role: 'member', customRole: 'Design lead' });
  });

  it('never gives more power than the person inviting has', async () => {
    const workspace = await team();
    const recruiter = await makeRole(workspace, 'Recruiter', 'invites.manage');
    const lead = await makeRole(workspace, 'Lead', 'tasks.assign');
    await give(workspace, sara, lee, recruiter.id);
    expect((await invite(workspace, lee, { role: 'admin' })).statusCode).toBe(403);
    const strong = { role: 'member', customRoleId: lead.id };
    expect((await invite(workspace, lee, strong)).statusCode).toBe(403);
    const same = { role: 'member', customRoleId: recruiter.id };
    expect((await invite(workspace, lee, same)).statusCode).toBe(201);
  });
});

describe('deleting a role', () => {
  it('makes its people and its open invites normal members', async () => {
    const workspace = await team();
    const role = await makeRole(workspace, 'Lead', 'audit.read');
    await give(workspace, sara, lee, role.id);
    const sent = await invite(workspace, sara, { role: 'member', customRoleId: role.id });

    const url = `${rolesUrl(workspace)}/${role.id}`;
    expect((await send('DELETE', url, sara.cookie)).statusCode).toBe(204);
    expect((await send('DELETE', url, sara.cookie)).statusCode).toBe(404);
    expect(await accessOf(workspace, lee)).toEqual({ role: 'member', customRole: null });
    const { token } = sent.json();
    expect((await send('POST', '/api/invites/accept', ann.cookie, { token })).statusCode).toBe(200);
    expect(await accessOf(workspace, ann)).toEqual({ role: 'member', customRole: null });

    const history = await audits(workspace);
    expect(history.find((row) => row.action === 'role.deleted')).toMatchObject({
      before: { name: 'Lead', powers: ['audit.read'] },
    });
    expect(history.filter((row) => row.action === 'member.role_changed').at(-1)).toMatchObject({
      entity_id: lee.id,
      before: { role: 'member', customRole: 'Lead' },
      after: { role: 'member' },
    });
  });
});
