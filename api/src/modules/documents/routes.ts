import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  MOST_FILE_BYTES,
  MOST_RECORDING_BYTES,
  documentChangeSchema,
  documentPlaceSchema,
  newFolderSchema,
  type Folder,
  meetingDaySchema,
  newDocumentSchema,
  type Document,
  type DocumentInList,
  type NewSuggestion,
  type Transcript,
} from '@driftline/shared';
import { requireUser } from '../../auth.js';
import { workspaceIdFrom } from '../access.js';
import { projectIdFrom } from '../projects/routes.js';
import { deleteDecision } from './decisions.js';
import { readFile, uploadFile } from './files.js';
import { createFolder, deleteFolder, listFolders, renameFolder } from './folders.js';
import { listenTo } from './listen.js';
import {
  askAboutMeeting,
  changeDocument,
  createDocument,
  deleteDocument,
  listDocuments,
  moveDocument,
  readDocument,
} from './service.js';

export async function documentRoutes(app: FastifyInstance) {
  app.get(
    '/api/workspaces/:id/projects/:projectId/documents',
    async (request, reply): Promise<DocumentInList[]> => {
      const user = await requireUser(request, reply);
      return listDocuments(user.id, workspaceIdFrom(request), projectIdFrom(request));
    },
  );

  app.post(
    '/api/workspaces/:id/projects/:projectId/documents',
    async (request, reply): Promise<{ id: string }> => {
      const user = await requireUser(request, reply);
      const document = newDocumentSchema.parse(request.body);
      const actor = { userId: user.id, requestId: request.id };
      const [workspaceId, projectId] = [workspaceIdFrom(request), projectIdFrom(request)];
      const id = await createDocument(actor, workspaceId, projectId, document);
      reply.status(201);
      return { id };
    },
  );

  app.get('/api/workspaces/:id/documents/:documentId', async (request, reply): Promise<Document> => {
    const user = await requireUser(request, reply);
    return readDocument(user.id, workspaceIdFrom(request), documentIdFrom(request));
  });

  app.put('/api/workspaces/:id/documents/:documentId', async (request, reply) => {
    const user = await requireUser(request, reply);
    const change = documentChangeSchema.parse(request.body);
    const actor = { userId: user.id, requestId: request.id };
    await changeDocument(actor, workspaceIdFrom(request), documentIdFrom(request), change);
    return reply.status(204).send();
  });

  app.delete('/api/workspaces/:id/documents/:documentId', async (request, reply) => {
    const user = await requireUser(request, reply);
    const actor = { userId: user.id, requestId: request.id };
    await deleteDocument(actor, workspaceIdFrom(request), documentIdFrom(request));
    return reply.status(204).send();
  });

  app.put('/api/workspaces/:id/documents/:documentId/folder', async (request, reply) => {
    const user = await requireUser(request, reply);
    const { folderId } = documentPlaceSchema.parse(request.body);
    const actor = { userId: user.id, requestId: request.id };
    await moveDocument(actor, workspaceIdFrom(request), documentIdFrom(request), folderId);
    return reply.status(204).send();
  });

  app.get(
    '/api/workspaces/:id/projects/:projectId/folders',
    async (request, reply): Promise<Folder[]> => {
      const user = await requireUser(request, reply);
      return listFolders(user.id, workspaceIdFrom(request), projectIdFrom(request));
    },
  );

  app.post(
    '/api/workspaces/:id/projects/:projectId/folders',
    async (request, reply): Promise<Folder> => {
      const user = await requireUser(request, reply);
      const { name } = newFolderSchema.parse(request.body);
      const actor = { userId: user.id, requestId: request.id };
      const [workspaceId, projectId] = [workspaceIdFrom(request), projectIdFrom(request)];
      reply.status(201);
      return createFolder(actor, workspaceId, projectId, name);
    },
  );

  app.patch('/api/workspaces/:id/folders/:folderId', async (request, reply) => {
    const user = await requireUser(request, reply);
    const { name } = newFolderSchema.parse(request.body);
    const actor = { userId: user.id, requestId: request.id };
    await renameFolder(actor, workspaceIdFrom(request), folderIdFrom(request), name);
    return reply.status(204).send();
  });

  app.delete('/api/workspaces/:id/folders/:folderId', async (request, reply) => {
    const user = await requireUser(request, reply);
    const actor = { userId: user.id, requestId: request.id };
    await deleteFolder(actor, workspaceIdFrom(request), folderIdFrom(request));
    return reply.status(204).send();
  });

  // The file itself. It is never shown as a page of ours, so it cannot run anything here.
  app.get('/api/workspaces/:id/files/:documentId', async (request, reply) => {
    const user = await requireUser(request, reply);
    const file = await readFile(user.id, workspaceIdFrom(request), documentIdFrom(request));
    const isDownload = !file.isShown || 'download' in (request.query as object);
    const name = encodeURIComponent(file.name);
    reply.header('content-type', file.isShown ? file.contentType : 'application/octet-stream');
    reply.header(
      'content-disposition',
      `${isDownload ? 'attachment' : 'inline'}; filename*=UTF-8''${name}`,
    );
    // The browser must not guess another type, such as a web page.
    reply.header('x-content-type-options', 'nosniff');
    // Nothing in it may load or run anything. A picture opened alone may show itself.
    reply.header(
      'content-security-policy',
      "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'",
    );
    reply.header('cache-control', 'private, no-store');
    return reply.send(file.data);
  });

  app.post(
    '/api/workspaces/:id/documents/:documentId/read-meeting',
    async (request, reply): Promise<NewSuggestion> => {
      const user = await requireUser(request, reply);
      const { heldOn } = meetingDaySchema.parse(request.body);
      const actor = { userId: user.id, requestId: request.id };
      const [workspaceId, documentId] = [workspaceIdFrom(request), documentIdFrom(request)];
      const suggestionId = await askAboutMeeting(actor, workspaceId, documentId, heldOn);
      reply.status(201);
      return { suggestionId };
    },
  );

  app.delete('/api/workspaces/:id/decisions/:decisionId', async (request, reply) => {
    const user = await requireUser(request, reply);
    const actor = { userId: user.id, requestId: request.id };
    const { decisionId } = z.object({ decisionId: z.uuid() }).parse(request.params);
    await deleteDecision(actor, workspaceIdFrom(request), decisionId);
    return reply.status(204).send();
  });
}

/** Turns a recording into text. The body of the request is the file itself. */
export async function recordingRoutes(app: FastifyInstance) {
  // Only in this function: all other routes still take nothing but JSON.
  app.addContentTypeParser(
    /^(audio|video)\//,
    { parseAs: 'buffer' },
    async (_request: FastifyRequest, body: Buffer) => body,
  );

  app.post(
    '/api/workspaces/:id/projects/:projectId/transcripts',
    { bodyLimit: MOST_RECORDING_BYTES },
    async (request, reply): Promise<Transcript> => {
      const user = await requireUser(request, reply);
      const actor = { userId: user.id, requestId: request.id };
      const [workspaceId, projectId] = [workspaceIdFrom(request), projectIdFrom(request)];
      const recording = Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0);
      const type = request.headers['content-type'] ?? '';
      return { text: await listenTo(actor, workspaceId, projectId, recording, type) };
    },
  );
}

/** Adds a file. The body of the request is the file itself, and its name is in a header. */
export async function fileRoutes(app: FastifyInstance) {
  // Only in this function: all other routes still take nothing but JSON.
  app.removeAllContentTypeParsers();
  app.addContentTypeParser(
    '*',
    { parseAs: 'buffer' },
    async (_request: FastifyRequest, body: Buffer) => body,
  );

  app.post(
    '/api/workspaces/:id/projects/:projectId/files',
    { bodyLimit: MOST_FILE_BYTES },
    async (request, reply): Promise<{ id: string }> => {
      const user = await requireUser(request, reply);
      const actor = { userId: user.id, requestId: request.id };
      const [workspaceId, projectId] = [workspaceIdFrom(request), projectIdFrom(request)];
      const { folderId = null } = z.object({ folderId: z.uuid().optional() }).parse(request.query);
      const upload = {
        // Headers can only hold plain letters, so the browser encodes the name.
        name: decodeName(request.headers['x-file-name']),
        contentType: String(request.headers['content-type'] ?? '').split(';')[0]!.trim(),
        data: Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0),
        folderId,
      };
      reply.status(201);
      return { id: await uploadFile(actor, workspaceId, projectId, upload) };
    },
  );
}

function decodeName(header: string | string[] | undefined) {
  try {
    return decodeURIComponent(String(header ?? ''));
  } catch {
    return '';
  }
}

function folderIdFrom(request: FastifyRequest): string {
  return z.object({ folderId: z.uuid() }).parse(request.params).folderId;
}

function documentIdFrom(request: FastifyRequest): string {
  return z.object({ documentId: z.uuid() }).parse(request.params).documentId;
}
