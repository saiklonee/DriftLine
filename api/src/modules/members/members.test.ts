import type { Member, Role, Workspace } from '@driftline/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addMember, closeAll, create, send, signUp, type Person } from '../../test/http.js';
import { holdWorkspace, rawSql, waitUntilBlockedBy } from '../../test/raw-sql.js';

let sara: Person;
let lee: Person;
let tom: Person;

beforeAll(async () => {
  [sara, lee, tom] = await Promise.all([signUp('Sara'), signUp('Lee'), signUp('Tom')]);
});
afterAll(closeAll);

/** A workspace that Sara owns. Lee and Tom get these roles, if any. */
async function team(leeRole?: Role, tomRole?: Role): Promise<Workspace> {
  const workspace = await create(sara, 'Team');
  if (leeRole) await addMember(workspace, sara, lee, leeRole);
  if (tomRole) await addMember(workspace, sara, tom, tomRole);
  return workspace;
}

const urlOf = (workspace: Workspace, person: Person) =>
  `/api/workspaces/${workspace.id}/members/${person.id}`;

function setRole(workspace: Workspace, by: Person, person: Person, role: string) {
  return send('PATCH', urlOf(workspace, person), by.cookie, { role });
}

function remove(workspace: Workspace, by: Person, person: Person) {
  return send('DELETE', urlOf(workspace, person), by.cookie);
}

/** Reads the roles with SQL, so it works even when nobody may ask the API. */
async function rolesIn(workspace: Workspace) {
  const { rows } = await rawSql(
    { workspaceId: workspace.id },
    'SELECT user_id, role FROM workspace_members',
  );
  const names = new Map([sara, lee, tom].map((person) => [person.id, person.name]));
  return Object.fromEntries(rows.map((row) => [names.get(row.user_id), row.role]));
}

async function lastAudit(workspace: Workspace) {
  const { rows } = await rawSql(
    { workspaceId: workspace.id },
    'SELECT action, actor_user_id, entity_id, before, after FROM audit_log ORDER BY created_at DESC LIMIT 1',
  );
  return rows[0];
}

describe('the job title', () => {
  const setTitle = (workspace: Workspace, by: Person, person: Person, jobTitle: string) =>
    send('PUT', `${urlOf(workspace, person)}/job-title`, by.cookie, { jobTitle });
  async function titleOfLee(workspace: Workspace) {
    const response = await send('GET', `/api/workspaces/${workspace.id}/members`, sara.cookie);
    return response.json().find((member: Member) => member.userId === lee.id).jobTitle;
  }

  it('can be chosen by the person, and changes no rights', async () => {
    const workspace = await team('member');
    expect(await titleOfLee(workspace)).toBeNull();
    expect((await setTitle(workspace, lee, lee, '  Owner ')).statusCode).toBe(204);
    expect(await titleOfLee(workspace)).toBe('Owner');
    expect(await rolesIn(workspace)).toEqual({ Sara: 'owner', Lee: 'member' });
    expect(await lastAudit(workspace)).toMatchObject({
      action: 'member.job_title_changed',
      actor_user_id: lee.id,
      entity_id: lee.id,
      before: { jobTitle: null },
      after: { jobTitle: 'Owner' },
    });
  });

  it('can be set by an admin for a member, but not for the owner', async () => {
    const workspace = await team('member', 'admin');
    expect((await setTitle(workspace, tom, lee, 'Developer')).statusCode).toBe(204);
    expect(await titleOfLee(workspace)).toBe('Developer');
    expect((await setTitle(workspace, tom, sara, 'Tester')).statusCode).toBe(403);
    expect((await setTitle(workspace, lee, tom, 'Tester')).statusCode).toBe(403);
  });

  it('goes away when the field is empty, and has at most 40 characters', async () => {
    const workspace = await team('member');
    await setTitle(workspace, lee, lee, 'Developer');
    await setTitle(workspace, lee, lee, '   ');
    expect(await titleOfLee(workspace)).toBeNull();
    expect((await setTitle(workspace, lee, lee, 'x'.repeat(41))).statusCode).toBe(400);
  });

  it('belongs to one workspace', async () => {
    const [one, other] = [await team('member'), await team('member')];
    await setTitle(one, lee, lee, 'Developer');
    expect(await titleOfLee(other)).toBeNull();
  });
});

describe('the member list', () => {
  it('shows people and roles to any member, owners first', async () => {
    const workspace = await team('member', 'admin');
    const response = await send('GET', `/api/workspaces/${workspace.id}/members`, lee.cookie);
    const members: Member[] = response.json();
    expect(members.map(({ name, role }) => [name, role])).toEqual([
      ['Sara', 'owner'],
      ['Tom', 'admin'],
      ['Lee', 'member'],
    ]);
    expect(Object.keys(members[0]!).sort()).toEqual([
      'customRole',
      'email',
      'image',
      'jobTitle',
      'joinedAt',
      'name',
      'role',
      'userId',
    ]);
  });
});

describe('a workspace you are not in', () => {
  it('hides its members and refuses changes with 404', async () => {
    const workspace = await team('member');
    const list = await send('GET', `/api/workspaces/${workspace.id}/members`, tom.cookie);
    const change = await setRole(workspace, tom, lee, 'admin');
    const removal = await remove(workspace, tom, lee);
    for (const response of [list, change, removal]) {
      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({ message: 'Workspace not found.' });
    }
    expect(await rolesIn(workspace)).toEqual({ Sara: 'owner', Lee: 'member' });
  });

  it('does not let an owner of one workspace change people in another', async () => {
    const workspace = await team('member');
    const toms = await create(tom, 'Toms');
    // Tom uses his own workspace's address, with Lee, who is not in it.
    expect((await remove(toms, tom, lee)).statusCode).toBe(404);
    expect(await rolesIn(workspace)).toEqual({ Sara: 'owner', Lee: 'member' });
  });
});

describe('changing a role', () => {
  it.each<[Role, Role, Role, number]>([
    // Lee's role, Tom's role, the new role for Tom, the answer
    ['owner', 'member', 'owner', 204],
    ['owner', 'owner', 'member', 204],
    ['admin', 'member', 'admin', 204],
    ['admin', 'admin', 'member', 204],
    ['admin', 'member', 'owner', 403],
    ['admin', 'owner', 'member', 403],
    ['member', 'member', 'admin', 403],
  ])('%s changes %s to %s: %i', async (leeRole, tomRole, next, status) => {
    const workspace = await team(leeRole, tomRole);
    expect((await setRole(workspace, lee, tom, next)).statusCode).toBe(status);
    expect((await rolesIn(workspace)).Tom).toBe(status === 204 ? next : tomRole);

    const audit = await lastAudit(workspace);
    if (status === 204) {
      expect(audit).toEqual({
        action: 'member.role_changed',
        actor_user_id: lee.id,
        entity_id: tom.id,
        before: { role: tomRole },
        after: { role: next },
      });
    } else {
      expect(audit.action).toBe('workspace.created');
    }
  });

  it('does not let a member or an admin promote themselves to owner', async () => {
    const workspace = await team('member', 'admin');
    expect((await setRole(workspace, lee, lee, 'admin')).statusCode).toBe(403);
    expect((await setRole(workspace, tom, tom, 'owner')).statusCode).toBe(403);
    expect(await rolesIn(workspace)).toEqual({ Sara: 'owner', Lee: 'member', Tom: 'admin' });
  });

  it('records nothing when the role stays the same', async () => {
    const workspace = await team('member');
    expect((await setRole(workspace, sara, lee, 'member')).statusCode).toBe(204);
    expect((await lastAudit(workspace)).action).toBe('workspace.created');
  });

  it('refuses a role that does not exist', async () => {
    const workspace = await team('member');
    expect((await setRole(workspace, sara, lee, 'boss')).statusCode).toBe(400);
  });
});

describe('removing and leaving', () => {
  it.each<[Role, Role, number]>([
    ['owner', 'owner', 204],
    ['admin', 'admin', 204],
    ['admin', 'member', 204],
    ['admin', 'owner', 403],
    ['member', 'member', 403],
  ])('%s removes %s: %i', async (leeRole, tomRole, status) => {
    const workspace = await team(leeRole, tomRole);
    expect((await remove(workspace, lee, tom)).statusCode).toBe(status);
    expect((await rolesIn(workspace)).Tom).toBe(status === 204 ? undefined : tomRole);
    expect((await lastAudit(workspace)).action).toBe(
      status === 204 ? 'member.removed' : 'workspace.created',
    );
  });

  it('lets anyone leave, and they lose access right away', async () => {
    const workspace = await team('member');
    expect((await remove(workspace, lee, lee)).statusCode).toBe(204);
    expect(await lastAudit(workspace)).toMatchObject({
      action: 'member.left',
      actor_user_id: lee.id,
      before: { role: 'member' },
    });
    expect((await send('GET', `/api/workspaces/${workspace.id}`, lee.cookie)).statusCode).toBe(404);
  });
});

describe('the last owner', () => {
  it('cannot be demoted or leave, until someone else is an owner', async () => {
    const workspace = await team('admin');
    for (const response of [
      await setRole(workspace, sara, sara, 'member'),
      await remove(workspace, sara, sara),
    ]) {
      expect(response.statusCode).toBe(409);
      expect(response.json().message).toContain('Make someone else an owner first');
    }

    await setRole(workspace, sara, lee, 'owner');
    expect((await remove(workspace, sara, sara)).statusCode).toBe(204);
    expect(await rolesIn(workspace)).toEqual({ Lee: 'owner' });
  });

  // Both requests are held at the same point and then let go together. Without
  // the lock, both would see two owners, and both would succeed.
  it.each<[string, (w: Workspace, by: Person, person: Person) => ReturnType<typeof send>]>([
    ['demote', (workspace, by, person) => setRole(workspace, by, person, 'member')],
    ['remove', remove],
  ])('survives two owners who %s each other at the same moment', async (_, attack) => {
    const workspace = await team('owner');
    const hold = await holdWorkspace(workspace.id);
    const both = Promise.all([attack(workspace, sara, lee), attack(workspace, lee, sara)]);
    await waitUntilBlockedBy(hold.client, 2);
    await hold.release();

    const statuses = (await both).map((response) => response.statusCode).sort();
    // The loser is no longer an owner (403), or no longer a member (404).
    expect(statuses[0]).toBe(204);
    expect([403, 404]).toContain(statuses[1]);
    const owners = Object.values(await rolesIn(workspace)).filter((role) => role === 'owner');
    expect(owners).toHaveLength(1);
  });

  it('survives two owners who both leave at the same moment', async () => {
    const workspace = await team('owner');
    const hold = await holdWorkspace(workspace.id);
    const both = Promise.all([remove(workspace, sara, sara), remove(workspace, lee, lee)]);
    await waitUntilBlockedBy(hold.client, 2);
    await hold.release();

    expect((await both).map((response) => response.statusCode).sort()).toEqual([204, 409]);
    expect(Object.values(await rolesIn(workspace))).toEqual(['owner']);
  });
});
