import { randomUUID } from 'node:crypto';
import { attachDatabasePool } from '@vercel/functions';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import type { Access } from '@driftline/shared';
import * as authSchema from './auth-schema.js';
import {
  calendarFeeds,
  customRoles,
  githubConnections,
  invites,
  workspaceMembers,
  workspaces,
} from './schema.js';

// The only way to reach workspace data. `pool` and `db` are not exported on
// purpose: other files cannot query without going through one of these doors.
//   withWorkspace     work inside a workspace you belong to
//   withMyWorkspaces  read the list of workspaces you belong to
//   withNewWorkspace  create a workspace
//   withInvite        read the one invite you hold the link to
//   withInvitedWorkspace  join the workspace of that invite
//   findConnection    where a call from GitHub belongs
//   findCalendar      whose calendar a secret address shows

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

/** The link is wrong, or its invite was used, cancelled or has expired. */
export class InvalidInviteError extends Error {
  override name = 'InvalidInviteError';

  constructor() {
    super('No open invite has this token');
  }
}

/** The columns that say what a member may do. They need a left join on `hasCustomRole`. */
export const memberAccess = {
  role: workspaceMembers.role,
  customRole: { id: customRoles.id, name: customRoles.name, powers: customRoles.powers },
};
export const hasCustomRole = and(
  eq(customRoles.workspaceId, workspaceMembers.workspaceId),
  eq(customRoles.id, workspaceMembers.customRoleId),
);

/**
 * Runs `work` in one transaction that can only see `workspaceId`.
 * If anything throws, every change made in `work` is undone.
 */
export async function withWorkspace<T>(
  userId: string,
  workspaceId: string,
  work: (tx: WorkspaceTx, access: Access) => Promise<T>,
): Promise<T> {
  return inTransaction({ userId, workspaceId }, async (tx) => {
    // Row-level security trusts the workspace id we just set, so check it here.
    const [access] = await tx
      .select(memberAccess)
      .from(workspaceMembers)
      .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
      .leftJoin(customRoles, hasCustomRole)
      .where(
        and(
          eq(workspaceMembers.workspaceId, workspaceId),
          eq(workspaceMembers.userId, userId),
          isNull(workspaces.deletedAt),
        ),
      );
    if (!access) throw new NotAMemberError();

    return work(tx, access);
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
  return inTransaction({ userId }, work);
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
  return inTransaction({ userId, workspaceId }, (tx) => work(tx, workspaceId));
}

/**
 * Runs `work` with only an invite link, so it needs no login. The policies then
 * show that one invite and its workspace's name, and allow no changes.
 */
export async function withInvite<T>(
  inviteHash: string,
  work: (tx: WorkspaceTx) => Promise<T>,
): Promise<T> {
  return inTransaction({ inviteHash }, work);
}

/**
 * Runs `work` inside the workspace of an open invite, for someone who is not a
 * member yet. `work` must still check that the invite is meant for this user.
 */
export async function withInvitedWorkspace<T>(
  userId: string,
  inviteHash: string,
  work: (tx: WorkspaceTx, invite: typeof invites.$inferSelect) => Promise<T>,
): Promise<T> {
  return inTransaction({ userId, inviteHash }, async (tx) => {
    const [found] = await tx
      .select({ invite: invites })
      .from(invites)
      .innerJoin(workspaces, eq(workspaces.id, invites.workspaceId))
      .where(and(eq(invites.tokenHash, inviteHash), isNull(workspaces.deletedAt)));
    if (!found) throw new InvalidInviteError();

    // From here on the normal rules of that workspace apply.
    await tx.execute(
      sql`SELECT set_config('app.workspace_id', ${found.invite.workspaceId}, true)`,
    );
    return work(tx, found.invite);
  });
}

/**
 * Where a call from GitHub belongs. Nobody is logged in, so what follows runs in
 * `withWorkspace` with the rights of the person who made the connection.
 */
export async function findConnection(connectionId: string) {
  return inTransaction({ connectionId }, async (tx) => {
    const [connection] = await tx
      .select()
      .from(githubConnections)
      .where(eq(githubConnections.id, connectionId));
    return connection;
  });
}

/** Whose calendar this is. What it shows is then read in `withWorkspace`, like all else. */
export async function findCalendar(calendarHash: string) {
  return inTransaction({ calendarHash }, async (tx) => {
    const [calendar] = await tx
      .select()
      .from(calendarFeeds)
      .where(eq(calendarFeeds.tokenHash, calendarHash));
    return calendar;
  });
}

type Settings = {
  userId?: string;
  workspaceId?: string;
  inviteHash?: string;
  connectionId?: string;
  calendarHash?: string;
};

async function inTransaction<T>(
  settings: Settings,
  work: (tx: WorkspaceTx) => Promise<T>,
): Promise<T> {
  const {
    userId = '',
    workspaceId = '',
    inviteHash = '',
    connectionId = '',
    calendarHash = '',
  } = settings;
  return db.transaction(async (tx) => {
    // `true` means "for this transaction only". Connections are shared between
    // requests, so a value that stayed behind could leak into the next one.
    await tx.execute(sql`
      SELECT set_config('app.user_id', ${userId}, true),
             set_config('app.workspace_id', ${workspaceId}, true),
             set_config('app.invite_hash', ${inviteHash}, true),
             set_config('app.connection_id', ${connectionId}, true),
             set_config('app.calendar_hash', ${calendarHash}, true)
    `);
    return work(tx);
  });
}
