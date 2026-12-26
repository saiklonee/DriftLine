import { randomUUID } from 'node:crypto';
import { attachDatabasePool } from '@vercel/functions';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import type { Role } from '@driftline/shared';
import * as authSchema from './auth-schema.js';
import { workspaceMembers, workspaces } from './schema.js';

// The only way to reach workspace data. `pool` and `db` are not exported on
// purpose: other files cannot query without going through one of these doors.
//   withWorkspace     work inside a workspace you belong to
//   withMyWorkspaces  read the list of workspaces you belong to
//   withNewWorkspace  create a workspace

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
// Without this, losing an unused connection would crash the whole server.
pool.on('error', (error) => console.error('Lost an idle database connection:', error.message));
// Vercel pauses a server that has no requests. This closes its unused connections
// first, so it does not wake up with dead ones. On your own machine it does nothing.
attachDatabasePool(pool);

const db = drizzle(pool);

/** Gives Better Auth its five login tables, and no others. */
export const authDatabase = drizzleAdapter(db, {
  provider: 'pg',
  schema: authSchema,
  // Sign-up writes a user and an account. Save both or neither.
  transaction: true,
});

/** The database handle that the doors below give to your code. */
export type WorkspaceTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Becomes a 404, so outsiders cannot learn that a workspace exists. */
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
  work: (tx: WorkspaceTx, role: Role) => Promise<T>,
): Promise<T> {
  return inTransaction(userId, workspaceId, async (tx) => {
    // Row-level security trusts the workspace id we just set, so check it here.
    const [membership] = await tx
      .select({ role: workspaceMembers.role })
      .from(workspaceMembers)
      .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
      .where(
        and(
          eq(workspaceMembers.workspaceId, workspaceId),
          eq(workspaceMembers.userId, userId),
          isNull(workspaces.deletedAt),
        ),
      );
    if (!membership) throw new NotAMemberError();

    return work(tx, membership.role);
  });
}

/**
 * Runs `work` with a user but no workspace. The policies then show only this
 * user's own memberships and the workspaces they point to, and allow no changes.
 */
export async function withMyWorkspaces<T>(
  userId: string,
  work: (tx: WorkspaceTx) => Promise<T>,
): Promise<T> {
  return inTransaction(userId, '', work);
}

/**
 * Runs `work` inside a workspace that does not exist yet. There is no
 * membership to check, and the id is made here, so it cannot be someone else's.
 */
export async function withNewWorkspace<T>(
  userId: string,
  work: (tx: WorkspaceTx, workspaceId: string) => Promise<T>,
): Promise<T> {
  const workspaceId = randomUUID();
  return inTransaction(userId, workspaceId, (tx) => work(tx, workspaceId));
}

async function inTransaction<T>(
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
    return work(tx);
  });
}
