import pg from 'pg';
import { expect, vi } from 'vitest';

// A direct connection as driftline_app, for tests only. It stands in for code
// that forgot to use withWorkspace, and shows what the database does on its own.
export const appPool = new pg.Pool({ connectionString: process.env.DATABASE_URL });

type Settings = {
  userId?: string;
  workspaceId?: string;
  inviteHash?: string;
  connectionId?: string;
  calendarHash?: string;
};

export async function rawSql(settings: Settings, query: string, values: unknown[] = []) {
  const client = await appPool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `SELECT set_config('app.user_id', $1, true),
              set_config('app.workspace_id', $2, true),
              set_config('app.invite_hash', $3, true),
              set_config('app.connection_id', $4, true),
              set_config('app.calendar_hash', $5, true)`,
      [
        settings.userId ?? '',
        settings.workspaceId ?? '',
        settings.inviteHash ?? '',
        settings.connectionId ?? '',
        settings.calendarHash ?? '',
      ],
    );
    const result = await client.query(query, values);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Opens a transaction that holds the lock on a workspace, so a test can line up
 * several requests behind it. Call `release` to let them all run at once.
 */
export async function holdWorkspace(workspaceId: string) {
  const client = await appPool.connect();
  await client.query('BEGIN');
  await client.query(`SELECT set_config('app.workspace_id', $1, true)`, [workspaceId]);
  await client.query('SELECT FROM workspaces FOR UPDATE');
  return {
    client,
    async release() {
      await client.query('COMMIT');
      client.release();
    },
  };
}

/** Waits until this many other connections are queued behind `client`. */
export async function waitUntilBlockedBy(client: pg.PoolClient, count = 1) {
  const { rows } = await client.query('SELECT pg_backend_pid() AS pid');
  await vi.waitFor(async () => {
    // A queue forms: the second request waits for the first one, not for us.
    const blocked = await appPool.query(
      `WITH RECURSIVE waiting AS (
         SELECT pid FROM pg_stat_activity WHERE $1 = ANY (pg_blocking_pids(pid))
         UNION
         SELECT a.pid FROM pg_stat_activity a, waiting w WHERE w.pid = ANY (pg_blocking_pids(a.pid))
       )
       SELECT count(*)::int AS count FROM waiting`,
      [rows[0].pid],
    );
    expect(blocked.rows[0].count).toBeGreaterThanOrEqual(count);
  });
}
