import { and, eq } from 'drizzle-orm';
import { MOST_FILE_BYTES, SHOWN_FILE_TYPES } from '@driftline/shared';
import { writeAudit } from '../../audit.js';
import { documentFiles, documents } from '../../db/schema.js';
import { withWorkspace } from '../../db/withWorkspace.js';
import { HttpError } from '../../errors.js';
import { lockWorkspace, type Actor } from '../access.js';
import { findProject } from '../projects/service.js';
import { checkFolder } from './folders.js';
import { aboutDocument, findDocument } from './service.js';

// Uploaded files, such as PDFs and pictures. Each one is a document of the kind "file", so it
// is listed, searched by its name, moved and deleted like any other.

export type Upload = { name: string; contentType: string; data: Buffer; folderId: string | null };

/** A type such as "application/pdf". Anything else the browser sends is not trusted. */
const TYPE = /^[a-z]+\/[a-z0-9.+-]+$/;
const MOST_NAME_CHARACTERS = 200;

export async function uploadFile(
  actor: Actor,
  workspaceId: string,
  projectId: string,
  { name, contentType, data, folderId }: Upload,
): Promise<string> {
  const fileName = name.trim().slice(0, MOST_NAME_CHARACTERS);
  if (fileName === '') throw new HttpError(400, 'The file has no name.');
  if (data.length === 0) throw new HttpError(400, 'This file is empty.');
  if (data.length > MOST_FILE_BYTES) throw new HttpError(413, 'A file can be at most 4 MB.');
  const type = TYPE.test(contentType) ? contentType : 'application/octet-stream';

  return withWorkspace(actor.userId, workspaceId, async (tx) => {
    await lockWorkspace(tx, workspaceId);
    await findProject(tx, workspaceId, projectId);
    await checkFolder(tx, workspaceId, projectId, folderId);
    const [document] = await tx
      .insert(documents)
      .values({
        workspaceId,
        projectId,
        kind: 'file',
        title: fileName,
        body: '',
        folderId,
        createdBy: actor.userId,
        updatedBy: actor.userId,
      })
      .returning({ id: documents.id, projectId: documents.projectId });
    await tx.insert(documentFiles).values({
      documentId: document!.id,
      workspaceId,
      projectId,
      name: fileName,
      contentType: type,
      size: data.length,
      data,
    });
    await writeAudit(tx, {
      ...aboutDocument(actor, workspaceId, document!),
      action: 'document.created',
      after: { kind: 'file', title: fileName, contentType: type, size: data.length },
    });
    return document!.id;
  });
}

/** The bytes, and how the browser may show them. */
export async function readFile(userId: string, workspaceId: string, documentId: string) {
  return withWorkspace(userId, workspaceId, async (tx) => {
    await findDocument(tx, workspaceId, documentId);
    const [file] = await tx
      .select()
      .from(documentFiles)
      .where(
        and(eq(documentFiles.workspaceId, workspaceId), eq(documentFiles.documentId, documentId)),
      );
    if (!file) throw new HttpError(404, 'File not found.');
    return { ...file, isShown: SHOWN_FILE_TYPES.includes(file.contentType) };
  });
}
