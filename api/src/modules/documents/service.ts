import { and, asc, count, desc, eq, isNull, sql } from 'drizzle-orm';
import {
  can,
  MOST_MEETING_CHARACTERS,
  type Document,
  type DocumentChange,
  type DocumentInList,
  type NewDocument,
} from '@driftline/shared';
import { readMeeting } from '../../ai/read-meeting.js';
import { writeAudit } from '../../audit.js';
import { user } from '../../db/auth-schema.js';
import { decisions, documentFiles, documents } from '../../db/schema.js';
import { withWorkspace, type WorkspaceTx } from '../../db/withWorkspace.js';
import { HttpError } from '../../errors.js';
import { lockWorkspace, notAllowed, type Actor } from '../access.js';
import { findProject } from '../projects/service.js';
import { askForPerson } from '../suggestions/ask.js';
import { saveMeeting, withdrawFromDocument } from '../suggestions/create.js';
import { checkFolder, findFolder } from './folders.js';

const PREVIEW = 200;

/** The documents of a project, the last changed one first. */
export async function listDocuments(
  userId: string,
  workspaceId: string,
  projectId: string,
): Promise<DocumentInList[]> {
  return withWorkspace(userId, workspaceId, async (tx) => {
    await findProject(tx, workspaceId, projectId);
    const counts = tx
      .select({ documentId: decisions.documentId, decisionCount: count().as('decision_count') })
      .from(decisions)
      .where(and(eq(decisions.workspaceId, workspaceId), isNull(decisions.deletedAt)))
      .groupBy(decisions.documentId)
      .as('counts');
    const rows = await tx
      .select({
        id: documents.id,
        kind: documents.kind,
        title: documents.title,
        preview: sql<string>`left(${documents.body}, ${PREVIEW})`,
        folderId: documents.folderId,
        file: fileInfo,
        createdBy: documents.createdBy,
        updatedByName: user.name,
        updatedAt: documents.updatedAt,
        decisionCount: counts.decisionCount,
      })
      .from(documents)
      .innerJoin(user, eq(user.id, documents.updatedBy))
      .leftJoin(counts, eq(counts.documentId, documents.id))
      .leftJoin(documentFiles, isFileOf)
      .where(
        and(
          eq(documents.workspaceId, workspaceId),
          eq(documents.projectId, projectId),
          isNull(documents.deletedAt),
        ),
      )
      .orderBy(desc(documents.updatedAt), desc(documents.id));
    return rows.map((row) => ({
      ...row,
      decisionCount: row.decisionCount ?? 0,
    }));
  });
}

export async function readDocument(
  userId: string,
  workspaceId: string,
  documentId: string,
): Promise<Document> {
  return withWorkspace(userId, workspaceId, async (tx) => {
    const document = await findDocument(tx, workspaceId, documentId);
    const [editor] = await tx
      .select({ name: user.name })
      .from(user)
      .where(eq(user.id, document.updatedBy));
    const made = await tx
      .select({
        id: decisions.id,
        text: decisions.text,
        quote: decisions.quote,
        createdBy: decisions.createdBy,
        createdAt: decisions.createdAt,
      })
      .from(decisions)
      .where(
        and(
          eq(decisions.workspaceId, workspaceId),
          eq(decisions.documentId, documentId),
          isNull(decisions.deletedAt),
        ),
      )
      .orderBy(asc(decisions.createdAt), asc(decisions.id));
    const [file] = await tx
      .select(fileInfo)
      .from(documentFiles)
      .where(
        and(eq(documentFiles.workspaceId, workspaceId), eq(documentFiles.documentId, documentId)),
      );
    const { id, projectId, kind, title, body, version, folderId, createdBy, updatedAt } = document;
    return {
      id,
      projectId,
      kind,
      title,
      body,
      version,
      folderId,
      file: file ?? null,
      createdBy,
      updatedByName: editor!.name,
      updatedAt,
      decisions: made,
    };
  });
}

export async function createDocument(
  actor: Actor,
  workspaceId: string,
  projectId: string,
  { kind, title, body, folderId = null }: NewDocument,
): Promise<string> {
  return withWorkspace(actor.userId, workspaceId, async (tx) => {
    await lockWorkspace(tx, workspaceId);
    await findProject(tx, workspaceId, projectId);
    await checkFolder(tx, workspaceId, projectId, folderId);
    const [document] = await tx
      .insert(documents)
      .values({
        workspaceId,
        projectId,
        kind,
        title,
        body,
        folderId,
        createdBy: actor.userId,
        updatedBy: actor.userId,
      })
      .returning({ id: documents.id, projectId: documents.projectId });
    await writeAudit(tx, {
      ...aboutDocument(actor, workspaceId, document!),
      action: 'document.created',
      // Without the text: it can be long, and the document has it.
      after: { kind, title },
    });
    return document!.id;
  });
}

/** Saves a document, but only if nobody else saved a newer version in the meantime. */
export async function changeDocument(
  actor: Actor,
  workspaceId: string,
  documentId: string,
  { title, body, version }: DocumentChange,
): Promise<void> {
  await withWorkspace(actor.userId, workspaceId, async (tx) => {
    await lockWorkspace(tx, workspaceId);
    const document = await findDocument(tx, workspaceId, documentId);
    if (document.version !== version) {
      throw new HttpError(409, 'Someone else changed this document while you were writing.');
    }
    // A file has no text. Only its name can change.
    if (document.kind === 'file' && body !== '') throw new HttpError(400, 'Invalid request.');
    if (document.title === title && document.body === body) return;

    await tx
      .update(documents)
      .set({ title, body, version: version + 1, updatedBy: actor.userId, updatedAt: new Date() })
      .where(isDocument(workspaceId, documentId));
    await writeAudit(tx, {
      ...aboutDocument(actor, workspaceId, document),
      action: 'document.changed',
      before: { title: document.title, version },
      after: { title, version: version + 1 },
    });
  });
}

/** Hides the document and its decisions, but keeps the rows. */
export async function deleteDocument(
  actor: Actor,
  workspaceId: string,
  documentId: string,
): Promise<void> {
  await withWorkspace(actor.userId, workspaceId, async (tx, access) => {
    await lockWorkspace(tx, workspaceId);
    const document = await findDocument(tx, workspaceId, documentId);
    if (document.createdBy !== actor.userId && !can(access, 'discussion.moderate')) {
      throw notAllowed();
    }

    const deletedAt = new Date();
    await tx.update(documents).set({ deletedAt }).where(isDocument(workspaceId, documentId));
    // Unlike the text of a document, the bytes of a file would fill the database.
    await tx
      .delete(documentFiles)
      .where(
        and(eq(documentFiles.workspaceId, workspaceId), eq(documentFiles.documentId, documentId)),
      );
    const hidden = await tx
      .update(decisions)
      .set({ deletedAt })
      .where(
        and(
          eq(decisions.workspaceId, workspaceId),
          eq(decisions.documentId, documentId),
          isNull(decisions.deletedAt),
        ),
      )
      .returning({ id: decisions.id });
    await writeAudit(
      tx,
      {
        ...aboutDocument(actor, workspaceId, document),
        action: 'document.deleted',
        before: { deletedAt: null },
        after: { deletedAt, decisions: hidden.map(({ id }) => id) },
      },
      ...(await withdrawFromDocument(tx, actor, workspaceId, documentId)),
    );
  });
}

/** Puts a document into a folder of its project, or takes it out with null. */
export async function moveDocument(
  actor: Actor,
  workspaceId: string,
  documentId: string,
  folderId: string | null,
): Promise<void> {
  await withWorkspace(actor.userId, workspaceId, async (tx) => {
    await lockWorkspace(tx, workspaceId);
    const document = await findDocument(tx, workspaceId, documentId);
    if (document.folderId === folderId) return;
    await checkFolder(tx, workspaceId, document.projectId, folderId);
    // Names, because the history should still be readable when the folder is gone.
    const nameOf = async (id: string | null) =>
      id === null ? null : (await findFolder(tx, workspaceId, id)).name;
    await tx.update(documents).set({ folderId }).where(isDocument(workspaceId, documentId));
    await writeAudit(tx, {
      ...aboutDocument(actor, workspaceId, document),
      action: 'document.moved',
      before: { folderId: document.folderId, folder: await nameOf(document.folderId) },
      after: { folderId, folder: await nameOf(folderId) },
    });
  });
}

/** Asks the AI what a meeting decided, and saves that as a suggestion. Nothing else changes. */
export async function askAboutMeeting(
  actor: Actor,
  workspaceId: string,
  documentId: string,
  heldOn: string,
): Promise<string> {
  const { document, meeting } = await askForPerson(
    actor,
    workspaceId,
    async (tx) => {
      const document = await findDocument(tx, workspaceId, documentId);
      if (document.kind !== 'meeting') throw new HttpError(400, 'Invalid request.');
      if (document.body.trim() === '') throw new HttpError(400, 'Paste the transcript first.');
      if (document.body.length > MOST_MEETING_CHARACTERS) {
        throw new HttpError(
          400,
          'The AI can read up to 15,000 characters at once. Split this meeting into two documents.',
        );
      }
      return document;
    },
    async (document, people) => ({
      document,
      meeting: await readMeeting({ body: document.body, heldOn }, people),
    }),
  );
  if (meeting.decisions.length + meeting.tasks.length === 0) {
    throw new HttpError(422, 'The AI found no decisions and no tasks in this meeting.');
  }

  return withWorkspace(actor.userId, workspaceId, async (tx) => {
    await lockWorkspace(tx, workspaceId);
    const { title, version } = await findDocument(tx, workspaceId, documentId);
    // The quotes must stand in the text that people see now.
    if (version !== document.version) {
      throw new HttpError(409, 'This document changed while the AI was reading. Try again.');
    }
    const place = { workspaceId, projectId: document.projectId };
    const { id, entries } = await saveMeeting(tx, actor, place, { documentId, title }, meeting);
    const [first, ...rest] = entries;
    await writeAudit(tx, first!, ...rest);
    return id;
  });
}

/** Finds a document that is not deleted, in a project that is not deleted either. */
export async function findDocument(tx: WorkspaceTx, workspaceId: string, documentId: string) {
  const [document] = await tx
    .select()
    .from(documents)
    .where(and(isDocument(workspaceId, documentId), isNull(documents.deletedAt)));
  if (!document) throw new HttpError(404, 'Document not found.');
  await findProject(tx, workspaceId, document.projectId);
  return document;
}

function isDocument(workspaceId: string, documentId: string) {
  return and(eq(documents.workspaceId, workspaceId), eq(documents.id, documentId));
}

export function aboutDocument(
  actor: Actor,
  workspaceId: string,
  document: { id: string; projectId: string },
) {
  return {
    workspaceId,
    projectId: document.projectId,
    actorUserId: actor.userId,
    requestId: actor.requestId,
    entityType: 'document',
    entityId: document.id,
  };
}

/** What a list shows about a file. Never the bytes: they can be megabytes. */
const fileInfo = {
  name: documentFiles.name,
  contentType: documentFiles.contentType,
  size: documentFiles.size,
};
const isFileOf = and(
  eq(documentFiles.workspaceId, documents.workspaceId),
  eq(documentFiles.documentId, documents.id),
);

