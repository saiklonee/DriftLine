import { and, asc, eq } from 'drizzle-orm';
import { canManageMember, type Member, type RoleChoice } from '@driftline/shared';
import { writeAudit } from '../../audit.js';
import { user } from '../../db/auth-schema.js';
import { customRoles, projects, tasks, workspaceMembers } from '../../db/schema.js';
import {
  hasCustomRole,
  memberAccess,
  NotAMemberError,
  withWorkspace,
  type WorkspaceTx,
} from '../../db/withWorkspace.js';
import { HttpError } from '../../errors.js';
import { lockWorkspace, notAllowed, roleInWords, roleToGive, type Actor } from '../access.js';
import { aboutTask } from '../tasks/service.js';

export async function listMembers(userId: string, workspaceId: string): Promise<Member[]> {
  return withWorkspace(userId, workspaceId, (tx) =>
    tx
      .select({
        userId: workspaceMembers.userId,
        name: user.name,
        email: user.email,
        image: user.image,
        ...memberAccess,
        jobTitle: workspaceMembers.jobTitle,
        joinedAt: workspaceMembers.createdAt,
      })
      .from(workspaceMembers)
      .innerJoin(user, eq(user.id, workspaceMembers.userId))
      .leftJoin(customRoles, hasCustomRole)
      .where(eq(workspaceMembers.workspaceId, workspaceId))
      // Owners come first, because the database lists the roles in that order. Members
      // without a custom role come last, because Postgres puts missing names at the end.
      .orderBy(asc(workspaceMembers.role), asc(customRoles.name), asc(user.name)),
  );
}

export async function changeRole(
  actor: Actor,
  workspaceId: string,
  memberId: string,
  choice: RoleChoice,
): Promise<void> {
  await withWorkspace(actor.userId, workspaceId, async (tx) => {
    const { mine, member, isLastOwner } = await lockMembers(
      tx,
      workspaceId,
      actor.userId,
      memberId,
    );
    if (!canManageMember(mine, member)) throw notAllowed();
    const chosen = await roleToGive(tx, workspaceId, mine, choice);
    if (member.role === chosen.role && member.customRole?.id === chosen.customRole?.id) return;
    if (isLastOwner) throw lastOwnerError();

    await tx.update(workspaceMembers).set(choice).where(isMember(workspaceId, memberId));
    await writeAudit(tx, {
      workspaceId,
      actorUserId: actor.userId,
      requestId: actor.requestId,
      action: 'member.role_changed',
      entityType: 'member',
      entityId: memberId,
      before: roleInWords(member),
      after: roleInWords(chosen),
    });
  });
}

/** You choose your own. Whoever may change someone's role may change this too. */
export async function changeJobTitle(
  actor: Actor,
  workspaceId: string,
  memberId: string,
  jobTitle: string | null,
): Promise<void> {
  await withWorkspace(actor.userId, workspaceId, async (tx) => {
    const { mine, member } = await lockMembers(tx, workspaceId, actor.userId, memberId);
    if (memberId !== actor.userId && !canManageMember(mine, member)) throw notAllowed();
    if (member.jobTitle === jobTitle) return;

    await tx.update(workspaceMembers).set({ jobTitle }).where(isMember(workspaceId, memberId));
    await writeAudit(tx, {
      workspaceId,
      actorUserId: actor.userId,
      requestId: actor.requestId,
      action: 'member.job_title_changed',
      entityType: 'member',
      entityId: memberId,
      before: { jobTitle: member.jobTitle },
      after: { jobTitle },
    });
  });
}

/** Removes someone, or lets you leave when `memberId` is yourself. */
export async function removeMember(
  actor: Actor,
  workspaceId: string,
  memberId: string,
): Promise<void> {
  await withWorkspace(actor.userId, workspaceId, async (tx) => {
    const { mine, member, isLastOwner } = await lockMembers(
      tx,
      workspaceId,
      actor.userId,
      memberId,
    );
    const isLeaving = memberId === actor.userId;
    if (!isLeaving && !canManageMember(mine, member)) throw notAllowed();
    if (isLastOwner) throw lastOwnerError();

    // Only members can have a task or manage a project, so take this person off them first.
    const unassigned = await tx
      .update(tasks)
      .set({ assigneeId: null, updatedAt: new Date() })
      .where(and(eq(tasks.workspaceId, workspaceId), eq(tasks.assigneeId, memberId)))
      .returning({ id: tasks.id, projectId: tasks.projectId });
    const unmanaged = await tx
      .update(projects)
      .set({ managerId: null })
      .where(and(eq(projects.workspaceId, workspaceId), eq(projects.managerId, memberId)))
      .returning({ id: projects.id });
    await tx.delete(workspaceMembers).where(isMember(workspaceId, memberId));
    await writeAudit(
      tx,
      {
        workspaceId,
        actorUserId: actor.userId,
        requestId: actor.requestId,
        action: isLeaving ? 'member.left' : 'member.removed',
        entityType: 'member',
        entityId: memberId,
        before: roleInWords(member),
      },
      ...unassigned.map((task) => ({
        ...aboutTask(actor, workspaceId, task),
        action: 'task.changed' as const,
        before: { assigneeId: memberId, assignee: member.name },
        after: { assigneeId: null, assignee: null },
      })),
      ...unmanaged.map((project) => ({
        workspaceId,
        projectId: project.id,
        actorUserId: actor.userId,
        requestId: actor.requestId,
        action: 'project.changed' as const,
        entityType: 'project',
        entityId: project.id,
        before: { managerId: memberId, manager: member.name },
        after: { managerId: null, manager: null },
      })),
    );
  });
}

/**
 * Makes other member changes wait, then reads the roles. Without the lock, two
 * owners could demote each other at the same moment and leave nobody in charge.
 * Your own role is read again too: it may have changed while we waited.
 */
async function lockMembers(tx: WorkspaceTx, workspaceId: string, myId: string, memberId: string) {
  await lockWorkspace(tx, workspaceId);
  const members = await tx
    .select({
      userId: workspaceMembers.userId,
      ...memberAccess,
      jobTitle: workspaceMembers.jobTitle,
      name: user.name,
    })
    .from(workspaceMembers)
    .innerJoin(user, eq(user.id, workspaceMembers.userId))
    .leftJoin(customRoles, hasCustomRole)
    .where(eq(workspaceMembers.workspaceId, workspaceId));

  const me = members.find((item) => item.userId === myId);
  if (!me) throw new NotAMemberError();
  const member = members.find((item) => item.userId === memberId);
  if (!member) throw new HttpError(404, 'This person is not in the workspace.');

  const owners = members.filter((item) => item.role === 'owner');
  return { mine: me, member, isLastOwner: member.role === 'owner' && owners.length === 1 };
}

function isMember(workspaceId: string, userId: string) {
  return and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId));
}

function lastOwnerError() {
  return new HttpError(409, 'A workspace needs an owner. Make someone else an owner first.');
}
