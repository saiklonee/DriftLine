import { randomUUID } from 'node:crypto';
import type { Invite, Role, Workspace } from '@driftline/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addMember, closeAll, create, send, signUp, type Person } from '../../test/http.js';
import { holdWorkspace, rawSql, waitUntilBlockedBy } from '../../test/raw-sql.js';

const BROKEN_LINK = { message: 'This invite link does not work any more. Ask for a new one.' };

let sara: Person;
let lee: Person;
let tom: Person;

beforeAll(async () => {
  [sara, lee, tom] = await Promise.all([signUp('Sara'), signUp('Lee'), signUp('Tom')]);
});
afterAll(closeAll);

const invitesUrl = (workspace: Workspace) => `/api/workspaces/${workspace.id}/invites`;

function invite(workspace: Workspace, by: Person, email: string, role = 'member') {
  return send('POST', invitesUrl(workspace), by.cookie, { email, role });
}

async function tokenFor(workspace: Workspace, person: Person, role?: string): Promise<string> {
  const response = await invite(workspace, sara, person.email, role);
  expect(response.statusCode).toBe(201);
  return response.json().token;
}

const preview = (token: string) => send('POST', '/api/invites/preview', '', { token });
const accept = (token: string, person: Person) =>
  send('POST', '/api/invites/accept', person.cookie, { token });

async function openInvites(workspace: Workspace): Promise<Invite[]> {
  return (await send('GET', invitesUrl(workspace), sara.cookie)).json();
}

async function membersOf(workspace: Workspace) {
  const { rows } = await rawSql(
    { workspaceId: workspace.id },
    'SELECT user_id, role FROM workspace_members ORDER BY created_at',
  );
  return rows;
}

async function auditOf(workspace: Workspace) {
  const { rows } = await rawSql(
    { workspaceId: workspace.id },
    'SELECT action, actor_user_id, before, after FROM audit_log ORDER BY created_at',
  );
  return rows;
}

describe('inviting', () => {
  it('lets the invited person join with the right role, and records each step', async () => {
    const workspace = await create(sara, 'Joining');
    const token = await tokenFor(workspace, lee, 'admin');

    // No login needed to look. The answer has only what the page shows.
    expect((await preview(token)).json()).toEqual({
      workspaceId: workspace.id,
      workspaceName: 'Joining',
      workspaceLogo: null,
      email: lee.email,
      role: 'admin',
      customRole: null,
      invitedBy: 'Sara',
    });
    const joined = await accept(token, lee);
    expect(joined.statusCode).toBe(200);
    expect(joined.json()).toEqual({ ...workspace, role: 'admin', lastChange: 3 });

    expect((await send('GET', `/api/workspaces/${workspace.id}`, lee.cookie)).json().role).toBe(
      'admin',
    );
    expect(await openInvites(workspace)).toEqual([]);
    expect((await auditOf(workspace)).slice(1)).toEqual([
      {
        action: 'invite.created',
        actor_user_id: sara.id,
        before: null,
        after: { email: lee.email, role: 'admin' },
      },
      {
        action: 'member.joined',
        actor_user_id: lee.id,
        before: null,
        after: { role: 'admin', inviteId: expect.any(String) },
      },
    ]);
  });

  it('never stores or lists the token', async () => {
    const workspace = await create(sara, 'Secret');
    const token = await tokenFor(workspace, lee);
    expect(token.length).toBeGreaterThanOrEqual(43); // 32 random bytes

    const stored = await rawSql({ workspaceId: workspace.id }, 'SELECT * FROM invites');
    expect(JSON.stringify(stored.rows)).not.toContain(token);
    expect(JSON.stringify(await auditOf(workspace))).not.toContain(token);
    const [listed] = await openInvites(workspace);
    expect(Object.keys(listed!).sort()).toEqual([
      'customRole',
      'email',
      'expiresAt',
      'id',
      'invitedBy',
      'role',
    ]);
  });

  it('expires after 7 days', async () => {
    const workspace = await create(sara, 'Week');
    await tokenFor(workspace, lee);
    const [listed] = await openInvites(workspace);
    const days = (new Date(listed!.expiresAt).getTime() - Date.now()) / (24 * 60 * 60 * 1000);
    expect(days).toBeCloseTo(7, 2);
  });

  it('matches the email whatever its capitals', async () => {
    const workspace = await create(sara, 'Capitals');
    const response = await invite(workspace, sara, `  ${lee.email.toUpperCase()} `);
    expect((await accept(response.json().token, lee)).statusCode).toBe(200);
  });

  it.each([
    [{ email: 'not-an-email', role: 'member' }, 'Enter an email address.'],
    [{ email: 'a@b.co', role: 'owner' }, undefined],
  ])('refuses %j', async (body, message) => {
    const workspace = await create(sara, 'Bad input');
    const response = await send('POST', invitesUrl(workspace), sara.cookie, body);
    expect(response.statusCode).toBe(400);
    if (message) expect(response.json()).toEqual({ message });
  });

  it('refuses someone who is already in, or already invited', async () => {
    const workspace = await create(sara, 'Twice');
    await tokenFor(workspace, lee);
    const again = await invite(workspace, sara, lee.email);
    expect(again.statusCode).toBe(409);
    expect(again.json().message).toContain('already has an invite');
    const self = await invite(workspace, sara, sara.email);
    expect(self.statusCode).toBe(409);
    expect(self.json().message).toContain('already in the workspace');
  });

  it('makes one invite when two admins invite the same person at once', async () => {
    const workspace = await create(sara, 'Race');
    const hold = await holdWorkspace(workspace.id);
    const both = Promise.all([
      invite(workspace, sara, lee.email),
      invite(workspace, sara, lee.email),
    ]);
    await waitUntilBlockedBy(hold.client, 2);
    await hold.release();
    expect((await both).map((response) => response.statusCode).sort()).toEqual([201, 409]);
    expect(await openInvites(workspace)).toHaveLength(1);
  });
});

describe('a link that must not work', () => {
  async function expectBroken(token: string, workspace: Workspace) {
    const looked = await preview(token);
    expect([looked.statusCode, looked.json()]).toEqual([404, BROKEN_LINK]);
    const tried = await accept(token, lee);
    expect([tried.statusCode, tried.json()]).toEqual([404, BROKEN_LINK]);
    expect((await membersOf(workspace)).map((row) => row.user_id)).not.toContain(lee.id);
  }

  it('was cancelled', async () => {
    const workspace = await create(sara, 'Cancelled');
    const token = await tokenFor(workspace, lee);
    const [listed] = await openInvites(workspace);
    const url = `${invitesUrl(workspace)}/${listed!.id}`;
    expect((await send('DELETE', url, sara.cookie)).statusCode).toBe(204);

    await expectBroken(token, workspace);
    expect(await openInvites(workspace)).toEqual([]);
    expect((await auditOf(workspace)).at(-1)).toMatchObject({
      action: 'invite.revoked',
      before: { email: lee.email, role: 'member' },
    });
    // It cannot be cancelled twice, and the person can be invited again.
    expect((await send('DELETE', url, sara.cookie)).statusCode).toBe(404);
    await tokenFor(workspace, lee);
  });

  it('has expired', async () => {
    const workspace = await create(sara, 'Expired');
    const token = await tokenFor(workspace, lee);
    await rawSql(
      { workspaceId: workspace.id },
      `UPDATE invites SET expires_at = now() - interval '1 second'`,
    );
    await expectBroken(token, workspace);
    expect(await openInvites(workspace)).toEqual([]);
  });

  it('is for a workspace that was deleted', async () => {
    const workspace = await create(sara, 'Gone');
    const token = await tokenFor(workspace, lee);
    await send('DELETE', `/api/workspaces/${workspace.id}`, sara.cookie, { confirmName: 'Gone' });
    await expectBroken(token, workspace);
  });

  it('was never made', async () => {
    const workspace = await create(sara, 'Guess');
    await expectBroken('a-guess', workspace);
  });

  it('was already used, even after the person was removed', async () => {
    const workspace = await create(sara, 'Used');
    const token = await tokenFor(workspace, lee);
    await accept(token, lee);
    await send('DELETE', `/api/workspaces/${workspace.id}/members/${lee.id}`, sara.cookie);
    await expectBroken(token, workspace);
  });
});

describe('accepting', () => {
  it('refuses a forwarded link and leaves the invite open for the right person', async () => {
    const workspace = await create(sara, 'Forwarded');
    const token = await tokenFor(workspace, lee);
    const response = await accept(token, tom);
    expect(response.statusCode).toBe(403);
    expect(response.json().message).toContain(lee.email);
    expect(await membersOf(workspace)).toHaveLength(1);
    expect((await accept(token, lee)).statusCode).toBe(200);
  });

  it('needs a login', async () => {
    const workspace = await create(sara, 'Login');
    const token = await tokenFor(workspace, lee);
    const response = await send('POST', '/api/invites/accept', '', { token });
    expect(response.statusCode).toBe(401);
  });

  it('works once when the same link is used ten times at the same moment', async () => {
    const workspace = await create(sara, 'Ten times');
    const token = await tokenFor(workspace, lee);
    const tries = await Promise.all(Array.from({ length: 10 }, () => accept(token, lee)));
    const statuses = tries.map((response) => response.statusCode).sort();
    expect(statuses).toEqual([200, ...Array<number>(9).fill(404)]);
    expect(await membersOf(workspace)).toHaveLength(2);
    const joins = (await auditOf(workspace)).filter((row) => row.action === 'member.joined');
    expect(joins).toHaveLength(1);
  });
});

describe('who may manage invites', () => {
  it.each<[Role | 'outsider', number, number, number]>([
    ['owner', 200, 201, 204],
    ['admin', 200, 201, 204],
    ['member', 403, 403, 403],
    ['outsider', 404, 404, 404],
  ])('%s: list %i, create %i, cancel %i', async (role, list, make, cancel) => {
    const workspace = await create(sara, `Managed by ${role}`);
    if (role !== 'outsider') await addMember(workspace, sara, tom, role);
    await tokenFor(workspace, lee);
    const [existing] = await openInvites(workspace);

    expect((await send('GET', invitesUrl(workspace), tom.cookie)).statusCode).toBe(list);
    const made = await invite(workspace, tom, `${randomUUID()}@test.invalid`);
    expect(made.statusCode).toBe(make);
    const url = `${invitesUrl(workspace)}/${existing!.id}`;
    expect((await send('DELETE', url, tom.cookie)).statusCode).toBe(cancel);
  });

  it('does not cancel an invite of another workspace', async () => {
    const workspace = await create(sara, 'Mine');
    await tokenFor(workspace, lee);
    const [existing] = await openInvites(workspace);
    const toms = await create(tom, 'Toms');
    const url = `${invitesUrl(toms)}/${existing!.id}`;
    expect((await send('DELETE', url, tom.cookie)).statusCode).toBe(404);
    expect(await openInvites(workspace)).toHaveLength(1);
  });
});
