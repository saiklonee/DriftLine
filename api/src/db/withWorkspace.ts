import { and, eq, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { workspaceMembers } from './schema.js';

// The only way to reach workspace data. `pool` and `db` are not exported on
// purpose: other files cannot query without choosing a workspace first.

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
// Without this, losing an unused connection would crash the whole server.
pool.on('error', (error) => console.error('Lost an idle database connection:', error.message));

const db = drizzle(pool);

/** The database handle that `withWorkspace` gives to your code. */
export type WorkspaceTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** The routes turn this into a 404, so outsiders cannot learn that a workspace exists. */
export class NotAMemberError extends Error {
  override name = 'NotAMemberError';

  constructor() {
    super('Not a member of this workspace');
  }
}

/**
 * Runs `work` in one transaction that can only see `workspaceId`.
 * If anything throws, every change made in `work` is undone.
 */
export async function withWorkspace<T>(
  userId: string,
  workspaceId: string,
  work: (tx: WorkspaceTx) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    // `true` means "for this transaction only". Connections are shared between
    // requests, so a value that stayed behind could leak into the next one.
    await tx.execute(sql`
      SELECT set_config('app.user_id', ${userId}, true),
             set_config('app.workspace_id', ${workspaceId}, true)
    `);

    // Row-level security trusts the workspace id we just set, so check it here.
    const [membership] = await tx
      .select({ role: workspaceMembers.role })
      .from(workspaceMembers)
      .where(
        and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId)),
      );
    if (!membership) throw new NotAMemberError();

    return work(tx);
  });
}
