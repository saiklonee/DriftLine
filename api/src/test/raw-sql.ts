import pg from 'pg';

// A direct connection as driftline_app, for tests only. It stands in for code
// that forgot to use withWorkspace, and shows what the database does on its own.
export const appPool = new pg.Pool({ connectionString: process.env.DATABASE_URL });

type Settings = { userId?: string; workspaceId?: string };

export async function rawSql(settings: Settings, query: string, values: unknown[] = []) {
  const client = await appPool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `SELECT set_config('app.user_id', $1, true), set_config('app.workspace_id', $2, true)`,
      [settings.userId ?? '', settings.workspaceId ?? ''],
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
