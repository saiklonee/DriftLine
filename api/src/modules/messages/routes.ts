import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  messageQuerySchema,
  newMessageSchema,
  type Mention,
  type MessagePage,
} from '@driftline/shared';
import { requireUser } from '../../auth.js';
import { workspaceIdFrom } from '../access.js';
import { projectIdFrom } from '../projects/routes.js';
import { deleteMessage, listMentions, listMessages, sendMessage } from './service.js';

export async function messageRoutes(app: FastifyInstance) {
  app.get(
    '/api/workspaces/:id/projects/:projectId/messages',
    async (request, reply): Promise<MessagePage> => {
      const user = await requireUser(request, reply);
      const { before } = messageQuerySchema.parse(request.query);
      return listMessages(user.id, workspaceIdFrom(request), projectIdFrom(request), before);
    },
  );

  app.post('/api/workspaces/:id/projects/:projectId/messages', async (request, reply) => {
    const user = await requireUser(request, reply);
    const message = newMessageSchema.parse(request.body);
    const actor = { userId: user.id, requestId: request.id };
    await sendMessage(actor, workspaceIdFrom(request), projectIdFrom(request), message);
    return reply.status(204).send();
  });

  app.get('/api/workspaces/:id/mentions', async (request, reply): Promise<Mention[]> => {
    const user = await requireUser(request, reply);
    return listMentions(user.id, workspaceIdFrom(request));
  });

  app.delete('/api/workspaces/:id/messages/:messageId', async (request, reply) => {
    const user = await requireUser(request, reply);
    const actor = { userId: user.id, requestId: request.id };
    await deleteMessage(actor, workspaceIdFrom(request), messageIdFrom(request));
    return reply.status(204).send();
  });
}

function messageIdFrom(request: FastifyRequest): string {
  return z.object({ messageId: z.uuid() }).parse(request.params).messageId;
}
