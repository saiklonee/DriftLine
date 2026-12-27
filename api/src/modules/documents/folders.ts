import { and, asc, eq, sql } from 'drizzle-orm';
import type { Folder } from '@driftline/shared';
import { writeAudit } from '../../audit.js';
import { docFolders, documents } from '../../db/schema.js';
import { withWorkspace, type WorkspaceTx } from '../../db/withWorkspace.js';
import { HttpError } from '../../errors.js';
import { lockWorkspace, type Actor } from '../access.js';
import { findProject } from '../projects/service.js';

// Folders on the Docs page of a project, such as "Design". Everyone in the workspace can make
// and change them, like documents. A deleted folder is gone, but its documents stay: they move
// to the top of the page.

export async function listFolders(
  userId: string,
  workspaceId: string,
  projectId: string,
): Promise<Folder[]> {
  return withWorkspace(userId, workspaceId, async (tx) => {
    await findProject(tx, workspaceId, projectId);
    return tx
      .select({ id: docFolders.id, name: docFolders.name })
      .from(docFolders)
      .where(and(eq(docFolders.workspaceId, workspaceId), eq(docFolders.projectId, projectId)))
      .orderBy(asc(sql`lower(${docFolders.name})`));
  });
}

export async function createFolder(
  actor: Actor,
  workspaceId: string,
  projectId: string,
  name: string,
): Promise<Folder> {
  return withWorkspace(actor.userId, workspaceId, async (tx) => {
    await lockWorkspace(tx, workspaceId);
    await findProject(tx, workspaceId, projectId);
    await refuseSameName(tx, workspaceId, projectId, name);
    const [folder] = await tx
      .insert(docFolders)
      .values({ workspaceId, projectId, name, createdBy: actor.userId })
      .returning();
    await writeAudit(tx, {
      ...aboutFolder(actor, folder!),
      action: 'folder.created',
      after: { name },
    });
    return { id: folder!.id, name };
  });
}

export async function renameFolder(
  actor: Actor,
  workspaceId: string,
  folderId: string,
  name: string,
): Promise<void> {
  await withWorkspace(actor.userId, workspaceId, async (tx) => {
    await lockWorkspace(tx, workspaceId);
    const folder = await findFolder(tx, workspaceId, folderId);
    if (folder.name === name) return;
    // Only "design" to "Design" is not another folder with the same name.
    if (folder.name.toLowerCase() !== name.toLowerCase()) {
      await refuseSameName(tx, workspaceId, folder.projectId, name);
    }
    await tx.update(docFolders).set({ name }).where(isFolder(workspaceId, folderId));
    await writeAudit(tx, {
      ...aboutFolder(actor, folder),
      action: 'folder.renamed',
      before: { name: folder.name },
      after: { name },
    });
  });
}

/** The documents in it move to the top first. Nothing but the folder is lost. */
export async function deleteFolder(actor: Actor, workspaceId: string, folderId: string) {
  await withWorkspace(actor.userId, workspaceId, async (tx) => {
    await lockWorkspace(tx, workspaceId);
    const folder = await findFolder(tx, workspaceId, folderId);
    const moved = await tx
      .update(documents)
      .set({ folderId: null })
      .where(and(eq(documents.workspaceId, workspaceId), eq(documents.folderId, folderId)))
      .returning({ id: documents.id });
    await tx.delete(docFolders).where(isFolder(workspaceId, folderId));
    await writeAudit(tx, {
      ...aboutFolder(actor, folder),
      action: 'folder.deleted',
      before: { name: folder.name },
      // Also the deleted ones, so that the history can say where they were.
      after: { movedDocuments: moved.map(({ id }) => id) },
    });
  });
}

/** Finds a folder of a project that is not deleted. Null is the top of the page. */
export async function findFolder(tx: WorkspaceTx, workspaceId: string, folderId: string) {
  const [folder] = await tx.select().from(docFolders).where(isFolder(workspaceId, folderId));
  if (!folder) throw new HttpError(404, 'This folder does not exist any more.');
  await findProject(tx, workspaceId, folder.projectId);
  return folder;
}

/** For a new document: the folder must be in the same project. */
export async function checkFolder(
  tx: WorkspaceTx,
  workspaceId: string,
  projectId: string,
  folderId: string | null,
) {
  if (folderId === null) return;
  const folder = await findFolder(tx, workspaceId, folderId);
  if (folder.projectId !== projectId) throw new HttpError(400, 'Invalid request.');
}

async function refuseSameName(
  tx: WorkspaceTx,
  workspaceId: string,
  projectId: string,
  name: string,
) {
  const [same] = await tx
    .select({ id: docFolders.id })
    .from(docFolders)
    .where(
      and(
        eq(docFolders.workspaceId, workspaceId),
        eq(docFolders.projectId, projectId),
        eq(sql`lower(${docFolders.name})`, name.toLowerCase()),
      ),
    );
  if (same) throw new HttpError(409, 'There is a folder with this name already.');
}

function isFolder(workspaceId: string, folderId: string) {
  return and(eq(docFolders.workspaceId, workspaceId), eq(docFolders.id, folderId));
}

function aboutFolder(actor: Actor, folder: { id: string; workspaceId: string; projectId: string }) {
  return {
    workspaceId: folder.workspaceId,
    projectId: folder.projectId,
    actorUserId: actor.userId,
    requestId: actor.requestId,
    entityType: 'folder',
    entityId: folder.id,
  };
}
