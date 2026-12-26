import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { auditLog, invites, workspaceMembers, workspaces } from '../db/schema.js';
import {
  NotAMemberError,
  withMyWorkspaces,
  withNewWorkspace,
  withWorkspace,
} from '../db/withWorkspace.js';
import { appPool, rawSql } from './raw-sql.js';

// The most important test file: workspace A must never reach workspace B.
//
// Sara is only in workspace A. Lee is only in workspace B. Mia is in both.
// Every workspace table has rows for both workspaces, so "sees only A" really
// means that B's rows exist and were hidden.

const A = randomUUID();
const B = randomUUID();

// The error code Postgres uses both for a missing GRANT and a broken policy.
const REFUSED = '42501';

async function createWorkspace(workspaceId: string, name: string, ownerId: string) {
  const owner = { userId: ownerId, workspaceId };
  await rawSql(owner, 'INSERT INTO workspaces (id, name, slug, created_by) VALUES ($1, $2, $2, $3)', [
    workspaceId,
    name,
    ownerId,
  ]);
  await rawSql(
    owner,
    `INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, 'owner')`,
    [workspaceId, ownerId],
  );
  await rawSql(
    owner,
    `INSERT INTO invites (workspace_id, email, role, token_hash, invited_by, expires_at)
     VALUES ($1, 'new@test.invalid', 'member', $2, $3, now() + interval '7 days')`,
    [workspaceId, `hash-${name}`, ownerId],
  );
  await rawSql(
    owner,
    `INSERT INTO audit_log (workspace_id, actor_user_id, action, entity_type, entity_id)
     VALUES ($1::uuid, $2, 'workspace.created', 'workspace', $1::uuid)`,
    [workspaceId, ownerId],
  );
}

beforeAll(async () => {
  await rawSql(
    {},
    `INSERT INTO "user" (id, name, email) VALUES
     ('sara', 'Sara', 'sara@test.invalid'),
     ('lee', 'Lee', 'lee@test.invalid'),
     ('mia', 'Mia', 'mia@test.invalid'),
     ('tom', 'Tom', 'tom@test.invalid')`,
  );
  await createWorkspace(A, 'a', 'sara');
  await createWorkspace(B, 'b', 'lee');
  const addMia = `INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, 'mia', 'member')`;
  await rawSql({ userId: 'sara', workspaceId: A }, addMia, [A]);
  await rawSql({ userId: 'lee', workspaceId: B }, addMia, [B]);
});

afterAll(() => appPool.end());

// Read from the database, not typed by hand, so a new table is tested as well.
const { rows: tables } = await appPool.query<{
  name: string;
  hasWorkspaceId: boolean;
  enabled: boolean;
  forced: boolean;
}>(`
  SELECT c.relname AS name,
         c.relrowsecurity AS enabled,
         c.relforcerowsecurity AS forced,
         EXISTS (
           SELECT FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attname = 'workspace_id'
         ) AS "hasWorkspaceId"
  FROM pg_class c
  WHERE c.relkind IN ('r', 'p') AND c.relnamespace = 'public'::regnamespace
  ORDER BY c.relname
`);

// workspaces is protected too, but there the workspace's own id is the key.
const protectedTables = tables
  .filter((table) => table.hasWorkspaceId || table.name === 'workspaces')
  .map((table) => ({ ...table, key: table.hasWorkspaceId ? 'workspace_id' : 'id' }));

describe('the setup itself', () => {
  it('runs in the test database, as a login that cannot skip row-level security', async () => {
    const { rows } = await appPool.query(`
      SELECT current_database() AS database, rolname, rolsuper, rolbypassrls
      FROM pg_roles WHERE rolname = current_user
    `);
    expect(rows).toEqual([
      { database: 'driftline_test', rolname: 'driftline_app', rolsuper: false, rolbypassrls: false },
    ]);
  });

  it('has only the five login tables without a workspace', () => {
    // If this fails, you added a table. Give it a workspace_id and policies.
    const unprotected = tables.filter((table) => !protectedTables.some((p) => p.name === table.name));
    expect(unprotected.map((table) => table.name)).toEqual([
      'account',
      'rate_limit',
      'session',
      'user',
      'verification',
    ]);
  });
});

describe.each(protectedTables)('raw SQL on $name', ({ name, key, enabled, forced }) => {
  it('has row-level security enabled and forced', () => {
    expect({ enabled, forced }).toEqual({ enabled: true, forced: true });
  });

  it('shows each workspace only its own rows, even without a WHERE', async () => {
    const query = `SELECT DISTINCT ${key} AS workspace FROM ${name}`;
    expect((await rawSql({ userId: 'sara', workspaceId: A }, query)).rows).toEqual([{ workspace: A }]);
    expect((await rawSql({ userId: 'lee', workspaceId: B }, query)).rows).toEqual([{ workspace: B }]);
  });

  it("hides B's rows from A when asked for them directly", async () => {
    const query = `SELECT * FROM ${name} WHERE ${key} = $1`;
    expect((await rawSql({ userId: 'sara', workspaceId: A }, query, [B])).rows).toEqual([]);
  });

  it('hides your own rows in B while you work in A', async () => {
    const query = `SELECT DISTINCT ${key} AS workspace FROM ${name}`;
    expect((await rawSql({ userId: 'mia', workspaceId: A }, query)).rows).toEqual([{ workspace: A }]);
  });

  it('shows nothing when the user and workspace are not set', async () => {
    expect((await rawSql({}, `SELECT * FROM ${name}`)).rows).toEqual([]);
    // And on a brand new connection, where the settings have never existed.
    const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await client.connect();
    const { rows } = await client.query(`SELECT * FROM ${name}`);
    await client.end();
    expect(rows).toEqual([]);
  });
});

describe('raw SQL writes from A into B', () => {
  const sara = { userId: 'sara', workspaceId: A };

  it.each([
    ['rename the workspace', `UPDATE workspaces SET name = 'hacked' WHERE id = $1`],
    ['change a role', `UPDATE workspace_members SET role = 'owner' WHERE workspace_id = $1`],
    ['remove a member', `DELETE FROM workspace_members WHERE workspace_id = $1`],
    ['revoke an invite', `UPDATE invites SET revoked_at = now() WHERE workspace_id = $1`],
  ])('cannot %s: no row is found', async (_name, query) => {
    expect((await rawSql(sara, query, [B])).rowCount).toBe(0);
  });

  it.each([
    [
      'create a workspace under another id',
      `INSERT INTO workspaces (id, name, slug, created_by) VALUES (gen_random_uuid(), 'x', $1, 'sara')`,
    ],
    [
      'add themselves as a member',
      `INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, 'sara', 'owner')`,
    ],
    [
      'create an invite',
      `INSERT INTO invites (workspace_id, email, role, token_hash, invited_by, expires_at)
       VALUES ($1, 'x@test.invalid', 'admin', 'hash-x', 'sara', now())`,
    ],
    [
      'write an audit row',
      `INSERT INTO audit_log (workspace_id, actor_user_id, action, entity_type, entity_id)
       VALUES ($1, 'sara', 'x', 'x', 'x')`,
    ],
    ['move an invite there', `UPDATE invites SET workspace_id = $1`],
    [
      'move a membership there',
      `UPDATE workspace_members SET workspace_id = $1 WHERE user_id = 'sara'`,
    ],
  ])('cannot %s: Postgres refuses', async (_name, query) => {
    await expect(rawSql(sara, query, [B])).rejects.toMatchObject({ code: REFUSED });
  });
});

describe('the audit log', () => {
  const sara = { userId: 'sara', workspaceId: A };

  it.each([
    ['changed', `UPDATE audit_log SET action = 'x'`],
    ['deleted', 'DELETE FROM audit_log'],
    ['emptied', 'TRUNCATE audit_log'],
  ])('cannot be %s, even in your own workspace', async (_name, query) => {
    await expect(rawSql(sara, query)).rejects.toMatchObject({ code: REFUSED });
  });

  it("cannot be written in someone else's name", async () => {
    const query = `INSERT INTO audit_log (workspace_id, actor_user_id, action, entity_type, entity_id)
                   VALUES ($1, 'mia', 'x', 'x', 'x')`;
    await expect(rawSql(sara, query, [A])).rejects.toMatchObject({ code: REFUSED });
  });
});

describe('the "my workspaces" list, before a workspace is chosen', () => {
  it.each([
    ['sara', ['a']],
    ['lee', ['b']],
    ['mia', ['a', 'b']],
    ['someone-else', []],
  ])('%s sees exactly %j', async (userId, expected) => {
    const { rows } = await rawSql({ userId }, 'SELECT name FROM workspaces ORDER BY name');
    expect(rows.map((row) => row.name)).toEqual(expected);
  });

  it('shows your own memberships but not your teammates', async () => {
    const { rows } = await rawSql({ userId: 'mia' }, 'SELECT DISTINCT user_id FROM workspace_members');
    expect(rows).toEqual([{ user_id: 'mia' }]);
  });

  it('is read-only', async () => {
    const update = await rawSql({ userId: 'mia' }, `UPDATE workspace_members SET role = 'owner'`);
    expect(update.rowCount).toBe(0);
  });
});

describe('withWorkspace', () => {
  it('gives a member the rows of that workspace only', async () => {
    const found = await withWorkspace('sara', A, async (tx) => ({
      workspaces: (await tx.select().from(workspaces)).map((row) => row.id),
      invites: (await tx.select().from(invites)).map((row) => row.workspaceId),
    }));
    expect(found).toEqual({ workspaces: [A], invites: [A] });
  });

  it.each([
    ['a workspace they are not in', 'sara', () => B],
    ['a workspace that does not exist', 'sara', () => randomUUID()],
    ['no user', '', () => A],
  ])('refuses %s, before running any work', async (_name, userId, workspaceId) => {
    const work = vi.fn();
    await expect(withWorkspace(userId, workspaceId(), work)).rejects.toThrow(NotAMemberError);
    expect(work).not.toHaveBeenCalled();
  });

  it('refuses an empty workspace id, which would otherwise mean "my workspaces"', async () => {
    const work = vi.fn();
    await expect(withWorkspace('sara', '', work)).rejects.toThrow();
    expect(work).not.toHaveBeenCalled();
  });

  it('gives the work the role of the person asking', async () => {
    expect(await withWorkspace('sara', A, async (_tx, role) => role)).toBe('owner');
    expect(await withWorkspace('mia', A, async (_tx, role) => role)).toBe('member');
  });

  it('refuses a deleted workspace, even for its owner', async () => {
    const deleted = randomUUID();
    await createWorkspace(deleted, 'deleted', 'tom');
    const tom = { userId: 'tom', workspaceId: deleted };
    await expect(withWorkspace('tom', deleted, async () => 'ok')).resolves.toBe('ok');

    await rawSql(tom, 'UPDATE workspaces SET deleted_at = now()');
    const work = vi.fn();
    await expect(withWorkspace('tom', deleted, work)).rejects.toThrow(NotAMemberError);
    expect(work).not.toHaveBeenCalled();
  });

  it('undoes every change when one step fails', async () => {
    const attempt = withWorkspace('sara', A, async (tx) => {
      await tx.update(workspaces).set({ name: 'half done' }).where(eq(workspaces.id, A));
      throw new Error('the next step failed');
    });
    await expect(attempt).rejects.toThrow('the next step failed');
    const [row] = await withWorkspace('sara', A, (tx) => tx.select().from(workspaces));
    expect(row?.name).toBe('a');
  });

  it('undoes the change when its audit row is refused', async () => {
    const attempt = withWorkspace('sara', A, async (tx) => {
      await tx.update(workspaces).set({ name: 'not audited' }).where(eq(workspaces.id, A));
      await tx.insert(auditLog).values({
        workspaceId: A,
        actorUserId: 'mia',
        action: 'workspace.renamed',
        entityType: 'workspace',
        entityId: A,
      });
    });
    await expect(attempt).rejects.toMatchObject({ cause: { code: REFUSED } });
    const [row] = await withWorkspace('sara', A, (tx) => tx.select().from(workspaces));
    expect(row?.name).toBe('a');
  });

  it('leaves no user or workspace behind on the pooled connection', async () => {
    // Watch the queries to get hold of the connection that withWorkspace borrows.
    const query = vi.spyOn(pg.Client.prototype, 'query');
    await withWorkspace('sara', A, async () => {});
    const client = query.mock.contexts[0] as pg.Client;
    query.mockRestore();

    const { rows } = await client.query(
      'SELECT current_user_id() AS "user", current_workspace_id() AS workspace',
    );
    expect(rows).toEqual([{ user: null, workspace: null }]);
  });

  it('keeps 100 mixed requests apart while they share pooled connections', async () => {
    const connections = new Set<unknown>();
    const requests = Array.from({ length: 100 }, async (_, i) => {
      const [userId, workspaceId] = i % 2 === 0 ? ['sara', A] : ['lee', B];
      const seen = await withWorkspace(userId, workspaceId, async (tx) => {
        const { rows } = await tx.execute(sql`SELECT pg_backend_pid() AS pid`);
        connections.add(rows[0]?.pid);
        return tx.selectDistinct({ id: workspaceMembers.workspaceId }).from(workspaceMembers);
      });
      expect(seen).toEqual([{ id: workspaceId }]);
    });
    await Promise.all(requests);
    // Fewer connections than requests, so they really were reused.
    expect(connections.size).toBeLessThan(100);
  });
});

describe('withMyWorkspaces', () => {
  it('shows only your own memberships', async () => {
    const rows = await withMyWorkspaces('mia', (tx) => tx.select().from(workspaceMembers));
    expect(rows.map((row) => row.userId)).toEqual(['mia', 'mia']);
    expect(new Set(rows.map((row) => row.workspaceId))).toEqual(new Set([A, B]));
  });

  it('cannot change anything', async () => {
    const changed = await withMyWorkspaces('sara', (tx) =>
      tx.update(workspaces).set({ name: 'hacked' }).returning(),
    );
    expect(changed).toEqual([]);
  });
});

describe('withNewWorkspace', () => {
  it('sees nothing of the workspaces you already have', async () => {
    const seen = await withNewWorkspace('sara', (tx) => tx.select().from(workspaces));
    expect(seen).toEqual([]);
  });

  it('cannot write into an existing workspace', async () => {
    const attempt = withNewWorkspace('sara', (tx) =>
      tx.insert(workspaceMembers).values({ workspaceId: B, userId: 'sara', role: 'owner' }),
    );
    await expect(attempt).rejects.toMatchObject({ cause: { code: REFUSED } });
  });
});

describe('an invite link, held by someone who is not a member', () => {
  const hash = (name: string) => `${name}-${A}`;
  const DAY = 24 * 60 * 60 * 1000;

  async function addInvite(name: string, dates: { accepted?: Date; revoked?: Date; expires?: Date }) {
    await rawSql(
      { userId: 'sara', workspaceId: A },
      `INSERT INTO invites (workspace_id, email, role, token_hash, invited_by, expires_at, accepted_at, revoked_at)
       VALUES ($1, 'new@test.invalid', 'member', $2, 'sara', $3, $4, $5)`,
      [A, hash(name), dates.expires ?? new Date(Date.now() + DAY), dates.accepted, dates.revoked],
    );
  }

  beforeAll(async () => {
    await addInvite('open', {});
    await addInvite('used', { accepted: new Date() });
    await addInvite('cancelled', { revoked: new Date() });
    await addInvite('expired', { expires: new Date(Date.now() - 1000) });
  });

  it('shows that one invite and its workspace, and nothing else', async () => {
    const holder = { inviteHash: hash('open') };
    const seen = await rawSql(holder, 'SELECT token_hash FROM invites');
    expect(seen.rows).toEqual([{ token_hash: hash('open') }]);
    expect((await rawSql(holder, 'SELECT id FROM workspaces')).rows).toEqual([{ id: A }]);
    expect((await rawSql(holder, 'SELECT * FROM workspace_members')).rows).toEqual([]);
    expect((await rawSql(holder, 'SELECT * FROM audit_log')).rows).toEqual([]);
  });

  it.each(['used', 'cancelled', 'expired', 'unknown'])('shows nothing for a link that is %s', async (name) => {
    const holder = { inviteHash: hash(name) };
    expect((await rawSql(holder, 'SELECT * FROM invites')).rows).toEqual([]);
    expect((await rawSql(holder, 'SELECT * FROM workspaces')).rows).toEqual([]);
  });

  it('cannot change the invite', async () => {
    const holder = { inviteHash: hash('open') };
    expect((await rawSql(holder, `UPDATE invites SET role = 'admin'`)).rowCount).toBe(0);
  });

  it('shows nothing extra while you work inside another workspace', async () => {
    const lee = { userId: 'lee', workspaceId: B, inviteHash: hash('open') };
    const { rows } = await rawSql(lee, 'SELECT DISTINCT workspace_id FROM invites');
    expect(rows).toEqual([{ workspace_id: B }]);
    expect((await rawSql(lee, 'SELECT id FROM workspaces')).rows).toEqual([{ id: B }]);
  });
});
