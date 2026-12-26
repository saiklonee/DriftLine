import type { FastifyRequest } from 'fastify';
import { and, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { can, type Action, type Role } from '@driftline/shared';
import { workspaces } from '../db/schema.js';
import { NotAMemberError, type WorkspaceTx } from '../db/withWorkspace.js';
import { HttpError } from '../errors.js';

// Small checks that every module inside a workspace uses.

/** Who is asking, and in which request. Every change records both. */
export type Actor = { userId: string; requestId: string };

export function workspaceIdFrom(request: FastifyRequest): string {
  const params = z.object({ id: z.uuid() }).safeParse(request.params);
  // Something that is not even an id gets the same answer as an unknown id.
  if (!params.success) throw new NotAMemberError();
  return params.data.id;
}

/** Check 3 of every protected route: does this role allow it? If not, 403. */
export function requirePermission(role: Role, action: Action) {
  if (!can(role, action)) throw notAllowed();
}

export function notAllowed() {
  return new HttpError(403, 'Your role does not allow this.');
}

/**
 * Makes other changes in this workspace wait until we are done, so what we read from
 * here on is still true when we save. Reading never waits.
 *
 * Every change starts with this. Because all of them lock the same row first, two
 * changes can never each hold something that the other one needs (a deadlock).
 */
export async function lockWorkspace(tx: WorkspaceTx, workspaceId: string) {
  const [workspace] = await tx
    .select()
    .from(workspaces)
    .where(and(eq(workspaces.id, workspaceId), isNull(workspaces.deletedAt)))
    .for('update');
  // Someone else deleted it a moment ago.
  if (!workspace) throw new NotAMemberError();
  return workspace;
}
