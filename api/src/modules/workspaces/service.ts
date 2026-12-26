import { randomBytes } from 'node:crypto';
import { and, asc, eq, isNull } from 'drizzle-orm';
import { can, type Action, type Role, type Workspace } from '@driftline/shared';
import { writeAudit } from '../../audit.js';
import { workspaceMembers, workspaces } from '../../db/schema.js';
import {
  NotAMemberError,
  withMyWorkspaces,
  withNewWorkspace,
  withWorkspace,
  type WorkspaceTx,
} from '../../db/withWorkspace.js';
import { HttpError } from '../../errors.js';

/** Who is asking, and in which request. Every change records both. */
export type Actor = { userId: string; requestId: string };

export async function listWorkspaces(userId: string): Promise<Workspace[]> {
  return withMyWorkspaces(userId, (tx) =>
    tx
      .select({
        id: workspaces.id,
        name: workspaces.name,
        slug: workspaces.slug,
        role: workspaceMembers.role,
      })
      .from(workspaces)
      .innerJoin(workspaceMembers, eq(workspaceMembers.workspaceId, workspaces.id))
      .where(and(eq(workspaceMembers.userId, userId), isNull(workspaces.deletedAt)))
      .orderBy(asc(workspaces.name)),
  );
}

export async function getWorkspace(userId: string, workspaceId: string): Promise<Workspace> {
  return withWorkspace(userId, workspaceId, async (tx, role) => {
    const [workspace] = await tx
      .select({ id: workspaces.id, name: workspaces.name, slug: workspaces.slug })
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId));
    if (!workspace) throw new NotAMemberError();
    return { ...workspace, role };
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
    return { id: workspaceId, name, slug, role: 'owner' };
  });
}

export async function renameWorkspace(
  actor: Actor,
  workspaceId: string,
  name: string,
): Promise<Workspace> {
  return withWorkspace(actor.userId, workspaceId, async (tx, role) => {
    requirePermission(role, 'workspace.rename');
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
    return { id: workspaceId, name, slug: before.slug, role };
  });
}

/** Hides the workspace from everyone, but keeps its rows and its history. */
export async function deleteWorkspace(
  actor: Actor,
  workspaceId: string,
  confirmName: string,
): Promise<void> {
  await withWorkspace(actor.userId, workspaceId, async (tx, role) => {
    requirePermission(role, 'workspace.delete');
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

/** Check 3 of every protected route: does this role allow it? If not, 403. */
function requirePermission(role: Role, action: Action) {
  if (!can(role, action)) throw new HttpError(403, 'Your role does not allow this.');
}

/**
 * Reads the workspace and makes other changes to it wait until we are done, so
 * the "before" value in the audit row is the one we really replaced.
 */
async function lockWorkspace(tx: WorkspaceTx, workspaceId: string) {
  const [workspace] = await tx
    .select()
    .from(workspaces)
    .where(and(eq(workspaces.id, workspaceId), isNull(workspaces.deletedAt)))
    .for('update');
  // Someone else deleted it a moment ago.
  if (!workspace) throw new NotAMemberError();
  return workspace;
}

/** Tries "acme" first, then "acme-3f9a1c" if another workspace has it. */
async function insertWithFreeSlug(
  tx: WorkspaceTx,
  values: { id: string; name: string; createdBy: string },
): Promise<string> {
  const base = toSlug(values.name);
  for (const slug of [base, `${base}-${randomBytes(3).toString('hex')}`]) {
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

/** "Café Acme!" becomes "cafe-acme". */
export function toSlug(name: string): string {
  const slug = name
    .normalize('NFKD') // splits é into e and an accent
    .replace(/\p{Mark}/gu, '') // drops the accent
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 40)
    .replace(/^-|-$/g, '');
  // A name with no Latin letters or digits, such as "東京".
  return slug || 'workspace';
}
