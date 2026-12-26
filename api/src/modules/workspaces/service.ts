import { and, asc, eq, isNull } from 'drizzle-orm';
import type { Workspace } from '@driftline/shared';
import { isAiReady } from '../../ai/provider.js';
import { writeAudit } from '../../audit.js';
import { customRoles, projects, workspaceMembers, workspaces } from '../../db/schema.js';
import {
  hasCustomRole,
  memberAccess,
  NotAMemberError,
  withMyWorkspaces,
  withNewWorkspace,
  withWorkspace,
  type WorkspaceTx,
} from '../../db/withWorkspace.js';
import { HttpError } from '../../errors.js';
import { lockWorkspace, requirePermission, type Actor } from '../access.js';
import { slugsToTry } from '../slug.js';

/** What everyone in a workspace may see of it. Their own role is added to this. */
export const workspaceFields = {
  id: workspaces.id,
  name: workspaces.name,
  slug: workspaces.slug,
  logo: workspaces.logo,
  isAiEnabled: workspaces.isAiEnabled,
  lastChange: workspaces.lastChange,
};

export async function listWorkspaces(userId: string): Promise<Workspace[]> {
  return withMyWorkspaces(userId, (tx) =>
    tx
      .select({ ...workspaceFields, ...memberAccess })
      .from(workspaces)
      .innerJoin(workspaceMembers, eq(workspaceMembers.workspaceId, workspaces.id))
      .leftJoin(customRoles, hasCustomRole)
      .where(and(eq(workspaceMembers.userId, userId), isNull(workspaces.deletedAt)))
      .orderBy(asc(workspaces.name)),
  );
}

export async function getWorkspace(userId: string, workspaceId: string): Promise<Workspace> {
  return withWorkspace(userId, workspaceId, async (tx, access) => {
    const [workspace] = await tx
      .select(workspaceFields)
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId));
    if (!workspace) throw new NotAMemberError();
    return { ...workspace, ...access };
  });
}

export async function createWorkspace(actor: Actor, name: string): Promise<Workspace> {
  return withNewWorkspace(actor.userId, async (tx, workspaceId) => {
    const slug = await insertWithFreeSlug(tx, { id: workspaceId, name, createdBy: actor.userId });
    await tx
      .insert(workspaceMembers)
      .values({ workspaceId, userId: actor.userId, role: 'owner' });
    await writeAudit(tx, {
      workspaceId,
      actorUserId: actor.userId,
      requestId: actor.requestId,
      action: 'workspace.created',
      entityType: 'workspace',
      entityId: workspaceId,
      after: { name, slug },
    });
    return {
      id: workspaceId,
      name,
      slug,
      logo: null,
      isAiEnabled: false,
      role: 'owner',
      customRole: null,
      lastChange: 1,
    };
  });
}

export async function renameWorkspace(
  actor: Actor,
  workspaceId: string,
  name: string,
): Promise<Workspace> {
  return withWorkspace(actor.userId, workspaceId, async (tx, access) => {
    requirePermission(access, 'workspace.edit');
    const before = await lockWorkspace(tx, workspaceId);
    await tx.update(workspaces).set({ name }).where(eq(workspaces.id, workspaceId));
    await writeAudit(tx, {
      workspaceId,
      actorUserId: actor.userId,
      requestId: actor.requestId,
      action: 'workspace.renamed',
      entityType: 'workspace',
      entityId: workspaceId,
      before: { name: before.name },
      after: { name },
    });
    return {
      id: workspaceId,
      name,
      slug: before.slug,
      logo: before.logo,
      isAiEnabled: before.isAiEnabled,
      ...access,
      lastChange: before.lastChange + 1,
    };
  });
}

/** Saves a new logo, or removes it when `logo` is null. */
export async function changeLogo(
  actor: Actor,
  workspaceId: string,
  logo: string | null,
): Promise<void> {
  await withWorkspace(actor.userId, workspaceId, async (tx, access) => {
    requirePermission(access, 'workspace.edit');
    const before = await lockWorkspace(tx, workspaceId);
    await tx.update(workspaces).set({ logo }).where(eq(workspaces.id, workspaceId));
    await writeAudit(tx, {
      workspaceId,
      actorUserId: actor.userId,
      requestId: actor.requestId,
      action: 'workspace.logo_changed',
      entityType: 'workspace',
      entityId: workspaceId,
      // Only whether there was one. The pictures would make the history very large.
      before: { hasLogo: before.logo !== null },
      after: { hasLogo: logo !== null },
    });
  });
}

/** Lets the AI read the chat, or stops it. */
export async function switchAi(
  actor: Actor,
  workspaceId: string,
  isEnabled: boolean,
): Promise<void> {
  await withWorkspace(actor.userId, workspaceId, async (tx, access) => {
    requirePermission(access, 'ai.switch');
    if (isEnabled && !isAiReady()) {
      throw new HttpError(409, 'The AI is not set up on this server yet.');
    }
    const before = await lockWorkspace(tx, workspaceId);
    if (before.isAiEnabled === isEnabled) return;
    await tx
      .update(workspaces)
      .set({ isAiEnabled: isEnabled })
      .where(eq(workspaces.id, workspaceId));
    if (isEnabled) {
      // People wrote the older messages without knowing that an AI would read them.
      await tx
        .update(projects)
        .set({ aiReadTo: before.lastChange })
        .where(eq(projects.workspaceId, workspaceId));
    }
    await writeAudit(tx, {
      workspaceId,
      actorUserId: actor.userId,
      requestId: actor.requestId,
      action: 'workspace.ai_changed',
      entityType: 'workspace',
      entityId: workspaceId,
      before: { isAiEnabled: before.isAiEnabled },
      after: { isAiEnabled: isEnabled },
    });
  });
}

/** Hides the workspace from everyone, but keeps its rows and its history. */
export async function deleteWorkspace(
  actor: Actor,
  workspaceId: string,
  confirmName: string,
): Promise<void> {
  await withWorkspace(actor.userId, workspaceId, async (tx, access) => {
    requirePermission(access, 'workspace.delete');
    const before = await lockWorkspace(tx, workspaceId);
    if (confirmName !== before.name) {
      throw new HttpError(400, 'The name does not match.');
    }
    const deletedAt = new Date();
    await tx.update(workspaces).set({ deletedAt }).where(eq(workspaces.id, workspaceId));
    await writeAudit(tx, {
      workspaceId,
      actorUserId: actor.userId,
      requestId: actor.requestId,
      action: 'workspace.deleted',
      entityType: 'workspace',
      entityId: workspaceId,
      before: { deletedAt: null },
      after: { deletedAt },
    });
  });
}

async function insertWithFreeSlug(
  tx: WorkspaceTx,
  values: { id: string; name: string; createdBy: string },
): Promise<string> {
  for (const slug of slugsToTry(values.name, 'workspace')) {
    // We cannot look for a taken slug first, because row-level security hides
    // other workspaces. The unique rule still sees them, so let it decide.
    const inserted = await tx
      .insert(workspaces)
      .values({ ...values, slug })
      .onConflictDoNothing({ target: workspaces.slug })
      .returning({ slug: workspaces.slug });
    if (inserted.length > 0) return slug;
  }
  throw new Error('Could not find a free slug');
}
