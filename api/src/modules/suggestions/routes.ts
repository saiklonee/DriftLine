import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  approvalSchema,
  briefSchema,
  type NewSuggestion,
  type SuggestionList,
} from '@driftline/shared';
import { readForgotten } from '../../ai/read-chat.js';
import { requireUser } from '../../auth.js';
import { workspaceIdFrom } from '../access.js';
import { projectIdFrom } from '../projects/routes.js';
import { approveSuggestion, listSuggestions, makePlan, refuseSuggestion } from './service.js';

export async function suggestionRoutes(app: FastifyInstance) {
  app.get('/api/workspaces/:id/suggestions', async (request, reply): Promise<SuggestionList> => {
    const user = await requireUser(request, reply);
    return listSuggestions(user.id, workspaceIdFrom(request));
  });

  app.post('/api/workspaces/:id/suggestions/:suggestionId/approve', async (request, reply) => {
    const user = await requireUser(request, reply);
    const approval = approvalSchema.parse(request.body);
    const actor = { userId: user.id, requestId: request.id };
    await approveSuggestion(
      actor,
      workspaceIdFrom(request),
      suggestionIdFrom(request),
      approval,
    );
    return reply.status(204).send();
  });

  app.post('/api/workspaces/:id/suggestions/:suggestionId/refuse', async (request, reply) => {
    const user = await requireUser(request, reply);
    const actor = { userId: user.id, requestId: request.id };
    await refuseSuggestion(actor, workspaceIdFrom(request), suggestionIdFrom(request));
    return reply.status(204).send();
  });

  app.post(
    '/api/workspaces/:id/projects/:projectId/plans',
    async (request, reply): Promise<NewSuggestion> => {
      const user = await requireUser(request, reply);
      const brief = briefSchema.parse(request.body);
      const actor = { userId: user.id, requestId: request.id };
      const id = await makePlan(actor, workspaceIdFrom(request), projectIdFrom(request), brief);
      reply.status(201);
      return { suggestionId: id };
    },
  );

  // The browser calls this when it opens a project, and does not wait for the answer.
  app.post('/api/workspaces/:id/projects/:projectId/read-chat', async (request, reply) => {
    const user = await requireUser(request, reply);
    const actor = { userId: user.id, requestId: request.id };
    await readForgotten(actor, workspaceIdFrom(request), projectIdFrom(request));
    return reply.status(204).send();
  });
}

function suggestionIdFrom(request: FastifyRequest): string {
  return z.object({ suggestionId: z.uuid() }).parse(request.params).suggestionId;
}
