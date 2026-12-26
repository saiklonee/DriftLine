import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  MOST_RECORDING_BYTES,
  documentChangeSchema,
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
import { listenTo } from './listen.js';
import {
  askAboutMeeting,
  changeDocument,
  createDocument,
  deleteDocument,
  listDocuments,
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

function documentIdFrom(request: FastifyRequest): string {
  return z.object({ documentId: z.uuid() }).parse(request.params).documentId;
}
