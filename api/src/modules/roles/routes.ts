import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { customRoleInputSchema, type CustomRole } from '@driftline/shared';
import { requireUser } from '../../auth.js';
import { workspaceIdFrom } from '../access.js';
import { changeRole, createRole, deleteRole, listRoles } from './service.js';

export async function roleRoutes(app: FastifyInstance) {
  app.get('/api/workspaces/:id/roles', async (request, reply): Promise<CustomRole[]> => {
    const user = await requireUser(request, reply);
    return listRoles(user.id, workspaceIdFrom(request));
  });

  app.post('/api/workspaces/:id/roles', async (request, reply): Promise<CustomRole> => {
    const user = await requireUser(request, reply);
    const input = customRoleInputSchema.parse(request.body);
    const actor = { userId: user.id, requestId: request.id };
    reply.status(201);
    return createRole(actor, workspaceIdFrom(request), input);
  });

  app.put('/api/workspaces/:id/roles/:roleId', async (request, reply) => {
    const user = await requireUser(request, reply);
    const input = customRoleInputSchema.parse(request.body);
    const actor = { userId: user.id, requestId: request.id };
    await changeRole(actor, workspaceIdFrom(request), roleIdFrom(request), input);
    return reply.status(204).send();
  });

  app.delete('/api/workspaces/:id/roles/:roleId', async (request, reply) => {
    const user = await requireUser(request, reply);
    const actor = { userId: user.id, requestId: request.id };
    await deleteRole(actor, workspaceIdFrom(request), roleIdFrom(request));
    return reply.status(204).send();
  });
}

function roleIdFrom(request: FastifyRequest): string {
  return z.object({ roleId: z.uuid() }).parse(request.params).roleId;
}
