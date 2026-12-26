import { and, desc, eq, gt, isNull, max, min, notExists, sql } from 'drizzle-orm';
import type { Connection } from '@driftline/shared';
import {
  oauthAccessToken,
  oauthClient,
  oauthConsent,
  oauthRefreshToken,
} from '../../db/auth-schema.js';
import { withMyWorkspaces, type WorkspaceTx } from '../../db/withWorkspace.js';
import { HttpError } from '../../errors.js';
import { nameOfApp } from '../../mcp/login.js';

// The apps that a person connected, such as Claude. Better Auth creates the tokens. It can
// also delete the permission, but the tokens that were made with it would go on working.
// So ending a connection is done here.
//
// Each "Allow" is a connection of its own, and all its tokens have the same
// `authorizationCodeId`. So two Claude accounts are two connections, and there is no limit.

/** All connections that still work, the last one first. */
export async function listConnections(userId: string): Promise<Connection[]> {
  // These tables belong to people, not to workspaces, so every query names the person.
  const rows = await withMyWorkspaces(userId, (tx) =>
    tx
      .select({
        id: oauthRefreshToken.authorizationCodeId,
        name: oauthClient.name,
        connectedAt: min(oauthRefreshToken.createdAt),
        usedAt: max(oauthRefreshToken.createdAt),
      })
      .from(oauthRefreshToken)
      .innerJoin(oauthClient, eq(oauthClient.clientId, oauthRefreshToken.clientId))
      .where(eq(oauthRefreshToken.userId, userId))
      .groupBy(oauthRefreshToken.authorizationCodeId, oauthClient.name)
      // Used tokens stay in the table. At least one must still work.
      .having(
        sql`bool_or(${and(isNull(oauthRefreshToken.revoked), gt(oauthRefreshToken.expiresAt, new Date()))})`,
      )
      .orderBy(desc(min(oauthRefreshToken.createdAt))),
  );
  return rows.map(({ id, name, connectedAt, usedAt }) => ({
    id: id!,
    appName: nameOfApp(name),
    connectedAt: connectedAt!,
    usedAt: usedAt!,
  }));
}

/** Ends one connection at once. The others go on, also those of the same app. */
export async function disconnect(userId: string, connectionId: string): Promise<void> {
  await withMyWorkspaces(userId, async (tx) => {
    const [deleted] = await tx
      .delete(oauthRefreshToken)
      .where(
        and(
          eq(oauthRefreshToken.userId, userId),
          eq(oauthRefreshToken.authorizationCodeId, connectionId),
        ),
      )
      .returning({ clientId: oauthRefreshToken.clientId });
    if (!deleted) throw new HttpError(404, 'This app is not connected any more.');
    await tx
      .delete(oauthAccessToken)
      .where(
        and(
          eq(oauthAccessToken.userId, userId),
          eq(oauthAccessToken.authorizationCodeId, connectionId),
        ),
      );
    await forgetConsent(tx, userId);
  });
}

/** After a new password. Whoever knew the old one may have connected something. */
export async function disconnectAll(userId: string): Promise<void> {
  await withMyWorkspaces(userId, async (tx) => {
    await tx.delete(oauthAccessToken).where(eq(oauthAccessToken.userId, userId));
    await tx.delete(oauthRefreshToken).where(eq(oauthRefreshToken.userId, userId));
    await forgetConsent(tx, userId);
  });
}

/** Without any connection left, the app has to ask the person again. */
async function forgetConsent(tx: WorkspaceTx, userId: string) {
  const otherConnections = tx
    .select({ id: oauthRefreshToken.id })
    .from(oauthRefreshToken)
    .where(
      and(
        eq(oauthRefreshToken.userId, userId),
        eq(oauthRefreshToken.clientId, oauthConsent.clientId),
      ),
    );
  await tx
    .delete(oauthConsent)
    .where(and(eq(oauthConsent.userId, userId), notExists(otherConnections)));
}
