import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { commentBodySchema, type Comment } from '@driftline/shared';
import { requireUser } from '../../auth.js';
import { workspaceIdFrom } from '../access.js';
import { taskIdFrom } from '../tasks/routes.js';
import { addComment, deleteComment, editComment, listComments } from './service.js';

export async function commentRoutes(app: FastifyInstance) {
  app.get(
    '/api/workspaces/:id/tasks/:taskId/comments',
    async (request, reply): Promise<Comment[]> => {
      const user = await requireUser(request, reply);
      return listComments(user.id, workspaceIdFrom(request), taskIdFrom(request));
    },
  );

  app.post('/api/workspaces/:id/tasks/:taskId/comments', async (request, reply) => {
    const user = await requireUser(request, reply);
    const { body } = commentBodySchema.parse(request.body);
    const actor = { userId: user.id, requestId: request.id };
    await addComment(actor, workspaceIdFrom(request), taskIdFrom(request), body);
    return reply.status(204).send();
  });

  app.patch('/api/workspaces/:id/comments/:commentId', async (request, reply) => {
    const user = await requireUser(request, reply);
    const { body } = commentBodySchema.parse(request.body);
    const actor = { userId: user.id, requestId: request.id };
    await editComment(actor, workspaceIdFrom(request), commentIdFrom(request), body);
    return reply.status(204).send();
  });

  app.delete('/api/workspaces/:id/comments/:commentId', async (request, reply) => {
    const user = await requireUser(request, reply);
    const actor = { userId: user.id, requestId: request.id };
    await deleteComment(actor, workspaceIdFrom(request), commentIdFrom(request));
    return reply.status(204).send();
  });
}

function commentIdFrom(request: FastifyRequest): string {
  return z.object({ commentId: z.uuid() }).parse(request.params).commentId;
}
