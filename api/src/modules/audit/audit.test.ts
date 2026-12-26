import type { AuditPage, Role } from '@driftline/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addMember, closeAll, create, send, signUp, type Person } from '../../test/http.js';
import { rawSql } from '../../test/raw-sql.js';

let sara: Person;
let lee: Person;

beforeAll(async () => {
  [sara, lee] = await Promise.all([signUp('Sara'), signUp('Lee')]);
});
afterAll(closeAll);

async function read(workspaceId: string, before?: string | null): Promise<AuditPage> {
  const query = before ? `?before=${before}` : '';
  const response = await send('GET', `/api/workspaces/${workspaceId}/audit${query}`, sara.cookie);
  expect(response.statusCode).toBe(200);
  return response.json();
}

describe('the audit log', () => {
  it('is newest first and names the people', async () => {
    const workspace = await create(sara, 'History');
    await addMember(workspace, sara, lee, 'member');
    const url = `/api/workspaces/${workspace.id}/members/${lee.id}`;
    await send('PATCH', url, sara.cookie, { role: 'admin' });

    const page = await read(workspace.id);
    expect(page.nextCursor).toBeNull();
    expect(page.entries).toMatchObject([
      {
        action: 'member.role_changed',
        actorName: 'Sara',
        memberName: 'Lee',
        before: { role: 'member' },
        after: { role: 'admin' },
      },
      { action: 'workspace.created', actorName: 'Sara', memberName: null },
    ]);
  });

  it('gives every entry exactly once, page by page, even when times are equal', async () => {
    const workspace = await create(sara, 'Long history');
    // One statement gives all of these the same time, the hardest case.
    await rawSql(
      { userId: sara.id, workspaceId: workspace.id },
      `INSERT INTO audit_log (workspace_id, actor_user_id, action, entity_type, entity_id)
       SELECT $1, $2, 'workspace.renamed', 'workspace', 'any' FROM generate_series(1, 69)`,
      [workspace.id, sara.id],
    );

    const first = await read(workspace.id);
    // Something new happens while they are reading. It must not shift the pages.
    await send('PATCH', `/api/workspaces/${workspace.id}`, sara.cookie, { name: 'New' });
    const second = await read(workspace.id, first.nextCursor);
    const third = await read(workspace.id, second.nextCursor);

    expect([first, second, third].map((page) => page.entries.length)).toEqual([30, 30, 10]);
    expect(third.nextCursor).toBeNull();
    const ids = [first, second, third].flatMap((page) => page.entries.map((entry) => entry.id));
    expect(new Set(ids).size).toBe(70);
  });

  it('cannot be opened at an entry of another workspace', async () => {
    const mine = await create(sara, 'Mine');
    const other = await create(lee, 'Other');
    const { rows } = await rawSql({ workspaceId: other.id }, 'SELECT id FROM audit_log');
    expect((await read(mine.id, rows[0].id)).entries).toEqual([]);
  });

  it.each<[Role | 'outsider', number]>([
    ['admin', 200],
    ['member', 403],
    ['outsider', 404],
  ])('%s: %i', async (role, status) => {
    const workspace = await create(sara, 'Who may read');
    if (role !== 'outsider') await addMember(workspace, sara, lee, role);
    const response = await send('GET', `/api/workspaces/${workspace.id}/audit`, lee.cookie);
    expect(response.statusCode).toBe(status);
  });
});
