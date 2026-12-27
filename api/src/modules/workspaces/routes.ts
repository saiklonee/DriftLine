import type { FastifyInstance } from 'fastify';
import {
  aiSettingSchema,
  deleteWorkspaceSchema,
  workspaceLogoSchema,
  workspaceNameSchema,
  type Workspace,
} from '@driftline/shared';
import { refuseGuests, requireUser } from '../../auth.js';
import { workspaceIdFrom } from '../access.js';
import {
  changeLogo,
  createWorkspace,
  deleteWorkspace,
  getWorkspace,
  listWorkspaces,
  renameWorkspace,
  switchAi,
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

  app.put('/api/workspaces/:id/logo', async (request, reply) => {
    const user = await requireUser(request, reply);
    const { logo } = workspaceLogoSchema.parse(request.body);
    const actor = { userId: user.id, requestId: request.id };
    await changeLogo(actor, workspaceIdFrom(request), logo);
    return reply.status(204).send();
  });

  app.put('/api/workspaces/:id/ai', async (request, reply) => {
    const user = await requireUser(request, reply);
    refuseGuests(user);
    const { isEnabled } = aiSettingSchema.parse(request.body);
    const actor = { userId: user.id, requestId: request.id };
    await switchAi(actor, workspaceIdFrom(request), isEnabled);
    return reply.status(204).send();
  });

  app.delete('/api/workspaces/:id', async (request, reply) => {
    const user = await requireUser(request, reply);
    const { confirmName } = deleteWorkspaceSchema.parse(request.body);
    const actor = { userId: user.id, requestId: request.id };
    await deleteWorkspace(actor, workspaceIdFrom(request), confirmName);
    return reply.status(204).send();
  });
}
