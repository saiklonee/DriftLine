import type { FastifyRequest } from 'fastify';
import { and, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { can, hasAllRightsOf, type Access, type Action, type RoleChoice } from '@driftline/shared';
import { user } from '../db/auth-schema.js';
import { customRoles, workspaceMembers, workspaces } from '../db/schema.js';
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
export function requirePermission(access: Access, action: Action) {
  if (!can(access, action)) throw notAllowed();
}

export function notAllowed() {
  return new HttpError(403, 'Your role does not allow this.');
}

/** Finds the role that someone wants to give, and checks that they may. */
export async function roleToGive(
  tx: WorkspaceTx,
  workspaceId: string,
  mine: Access,
  { role, customRoleId }: RoleChoice,
): Promise<Access> {
  const chosen: Access = { role, customRole: await findCustomRole(tx, workspaceId, customRoleId) };
  if (!hasAllRightsOf(mine, chosen)) {
    throw new HttpError(403, 'You cannot give a role that may do more than your own.');
  }
  return chosen;
}

export async function findCustomRole(tx: WorkspaceTx, workspaceId: string, id: string | null) {
  if (id === null) return null;
  const [customRole] = await tx
    .select({ id: customRoles.id, name: customRoles.name, powers: customRoles.powers })
    .from(customRoles)
    .where(and(eq(customRoles.workspaceId, workspaceId), eq(customRoles.id, id)));
  if (!customRole) throw new HttpError(404, 'This role does not exist any more.');
  return customRole;
}

/** A role in the history. It has the name, so it can still be read when the role is gone. */
export function roleInWords({ role, customRole }: Access) {
  return customRole ? { role, customRole: customRole.name } : { role };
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

/** For the history, which can still be read when the person has left. Refuses outsiders. */
export async function nameOfMember(tx: WorkspaceTx, workspaceId: string, userId: string | null) {
  if (userId === null) return null;
  const [member] = await tx
    .select({ name: user.name })
    .from(workspaceMembers)
    .innerJoin(user, eq(user.id, workspaceMembers.userId))
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId)));
  if (!member) throw new HttpError(400, 'This person is not in the workspace.');
  return member.name;
}
