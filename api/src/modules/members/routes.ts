import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { changeJobTitleSchema, changeRoleSchema, type Member } from '@driftline/shared';
import { requireUser } from '../../auth.js';
import { workspaceIdFrom } from '../access.js';
import { changeJobTitle, changeRole, listMembers, removeMember } from './service.js';

export async function memberRoutes(app: FastifyInstance) {
  app.get('/api/workspaces/:id/members', async (request, reply): Promise<Member[]> => {
    const user = await requireUser(request, reply);
    return listMembers(user.id, workspaceIdFrom(request));
  });

  app.patch('/api/workspaces/:id/members/:userId', async (request, reply) => {
    const user = await requireUser(request, reply);
    const { role } = changeRoleSchema.parse(request.body);
    const actor = { userId: user.id, requestId: request.id };
    await changeRole(actor, workspaceIdFrom(request), memberIdFrom(request), role);
    return reply.status(204).send();
  });

  app.put('/api/workspaces/:id/members/:userId/job-title', async (request, reply) => {
    const user = await requireUser(request, reply);
    const { jobTitle } = changeJobTitleSchema.parse(request.body);
    const actor = { userId: user.id, requestId: request.id };
    await changeJobTitle(actor, workspaceIdFrom(request), memberIdFrom(request), jobTitle);
    return reply.status(204).send();
  });

  app.delete('/api/workspaces/:id/members/:userId', async (request, reply) => {
    const user = await requireUser(request, reply);
    const actor = { userId: user.id, requestId: request.id };
    await removeMember(actor, workspaceIdFrom(request), memberIdFrom(request));
    return reply.status(204).send();
  });
}

function memberIdFrom(request: FastifyRequest): string {
  return z.object({ userId: z.string() }).parse(request.params).userId;
}
