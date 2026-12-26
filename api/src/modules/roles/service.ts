import { and, asc, eq } from 'drizzle-orm';
import { roleSchema, type CustomRole, type CustomRoleInput } from '@driftline/shared';
import { writeAudit } from '../../audit.js';
import { customRoles, invites, workspaceMembers } from '../../db/schema.js';
import { withWorkspace, type WorkspaceTx } from '../../db/withWorkspace.js';
import { HttpError } from '../../errors.js';
import { lockWorkspace, requirePermission, type Actor } from '../access.js';

// The roles that owners make themselves. The three built-in ones are in
// shared/src/permissions.ts and cannot be changed.

export async function listRoles(userId: string, workspaceId: string): Promise<CustomRole[]> {
  return withWorkspace(userId, workspaceId, (tx) => findRoles(tx, workspaceId));
}

export async function createRole(
  actor: Actor,
  workspaceId: string,
  input: CustomRoleInput,
): Promise<CustomRole> {
  return withWorkspace(actor.userId, workspaceId, async (tx, access) => {
    requirePermission(access, 'roles.manage');
    await lockWorkspace(tx, workspaceId);
    await checkNameIsFree(tx, workspaceId, input.name);

    const [created] = await tx
      .insert(customRoles)
      .values({ workspaceId, ...input })
      .returning({ id: customRoles.id });
    const { id } = created!;
    await writeAudit(tx, {
      workspaceId,
      actorUserId: actor.userId,
      requestId: actor.requestId,
      action: 'role.created',
      entityType: 'role',
      entityId: id,
      after: input,
    });
    return { id, ...input };
  });
}

/** Everyone who has the role may do more, or less, from their next request on. */
export async function changeRole(
  actor: Actor,
  workspaceId: string,
  roleId: string,
  input: CustomRoleInput,
): Promise<void> {
  await withWorkspace(actor.userId, workspaceId, async (tx, access) => {
    requirePermission(access, 'roles.manage');
    await lockWorkspace(tx, workspaceId);
    const before = await getRole(tx, workspaceId, roleId);
    if (before.name === input.name && before.powers.join() === input.powers.join()) return;
    await checkNameIsFree(tx, workspaceId, input.name, roleId);

    await tx.update(customRoles).set(input).where(isRole(workspaceId, roleId));
    await writeAudit(tx, {
      workspaceId,
      actorUserId: actor.userId,
      requestId: actor.requestId,
      action: 'role.changed',
      entityType: 'role',
      entityId: roleId,
      before: { name: before.name, powers: before.powers },
      after: input,
    });
  });
}

/** Whoever has the role becomes a normal member. An open invite then gives that as well. */
export async function deleteRole(
  actor: Actor,
  workspaceId: string,
  roleId: string,
): Promise<void> {
  await withWorkspace(actor.userId, workspaceId, async (tx, access) => {
    requirePermission(access, 'roles.manage');
    await lockWorkspace(tx, workspaceId);
    const { name, powers } = await getRole(tx, workspaceId, roleId);

    // Members and invites point at the role, so take it off them first.
    const members = await tx
      .update(workspaceMembers)
      .set({ customRoleId: null })
      .where(
        and(
          eq(workspaceMembers.workspaceId, workspaceId),
          eq(workspaceMembers.customRoleId, roleId),
        ),
      )
      .returning({ userId: workspaceMembers.userId });
    await tx
      .update(invites)
      .set({ customRoleId: null })
      .where(and(eq(invites.workspaceId, workspaceId), eq(invites.customRoleId, roleId)));
    await tx.delete(customRoles).where(isRole(workspaceId, roleId));
    await writeAudit(
      tx,
      {
        workspaceId,
        actorUserId: actor.userId,
        requestId: actor.requestId,
        action: 'role.deleted',
        entityType: 'role',
        entityId: roleId,
        before: { name, powers },
      },
      ...members.map((member) => ({
        workspaceId,
        actorUserId: actor.userId,
        requestId: actor.requestId,
        action: 'member.role_changed' as const,
        entityType: 'member',
        entityId: member.userId,
        before: { role: 'member', customRole: name },
        after: { role: 'member' },
      })),
    );
  });
}

function findRoles(tx: WorkspaceTx, workspaceId: string) {
  return tx
    .select({ id: customRoles.id, name: customRoles.name, powers: customRoles.powers })
    .from(customRoles)
    .where(eq(customRoles.workspaceId, workspaceId))
    .orderBy(asc(customRoles.name));
}

/** Two roles with one name could not be told apart, and neither could a second "Owner". */
async function checkNameIsFree(tx: WorkspaceTx, workspaceId: string, name: string, myId?: string) {
  const others = (await findRoles(tx, workspaceId)).filter((role) => role.id !== myId);
  const taken = [...roleSchema.options, ...others.map((role) => role.name.toLowerCase())];
  if (taken.includes(name.toLowerCase())) {
    throw new HttpError(409, 'There is already a role with this name.');
  }
}

async function getRole(tx: WorkspaceTx, workspaceId: string, roleId: string): Promise<CustomRole> {
  const role = (await findRoles(tx, workspaceId)).find((item) => item.id === roleId);
  if (!role) throw new HttpError(404, 'This role does not exist any more.');
  return role;
}

function isRole(workspaceId: string, roleId: string) {
  return and(eq(customRoles.workspaceId, workspaceId), eq(customRoles.id, roleId));
}
