import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { deleteWorkspaceSchema, workspaceNameSchema, type Workspace } from '@driftline/shared';
import { requireUser } from '../../auth.js';
import { NotAMemberError } from '../../db/withWorkspace.js';
import {
  createWorkspace,
  deleteWorkspace,
  getWorkspace,
  listWorkspaces,
  renameWorkspace,
} from './service.js';

// Routes read the request and send the answer. The rules are in service.ts.
export async function workspaceRoutes(app: FastifyInstance) {
  app.get('/api/workspaces', async (request, reply): Promise<Workspace[]> => {
    const user = await requireUser(request, reply);
    return listWorkspaces(user.id);
  });

  app.post('/api/workspaces', async (request, reply): Promise<Workspace> => {
    const user = await requireUser(request, reply);
    const { name } = workspaceNameSchema.parse(request.body);
    reply.status(201);
    return createWorkspace({ userId: user.id, requestId: request.id }, name);
  });

  app.get('/api/workspaces/:id', async (request, reply): Promise<Workspace> => {
    const user = await requireUser(request, reply);
    return getWorkspace(user.id, workspaceIdFrom(request));
  });

  app.patch('/api/workspaces/:id', async (request, reply): Promise<Workspace> => {
    const user = await requireUser(request, reply);
    const { name } = workspaceNameSchema.parse(request.body);
    const actor = { userId: user.id, requestId: request.id };
    return renameWorkspace(actor, workspaceIdFrom(request), name);
  });

  app.delete('/api/workspaces/:id', async (request, reply) => {
    const user = await requireUser(request, reply);
    const { confirmName } = deleteWorkspaceSchema.parse(request.body);
    const actor = { userId: user.id, requestId: request.id };
    await deleteWorkspace(actor, workspaceIdFrom(request), confirmName);
    return reply.status(204).send();
  });
}

function workspaceIdFrom(request: FastifyRequest): string {
  const params = z.object({ id: z.uuid() }).safeParse(request.params);
  // Something that is not even an id gets the same answer as an unknown id.
  if (!params.success) throw new NotAMemberError();
  return params.data.id;
}
