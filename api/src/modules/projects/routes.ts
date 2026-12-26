import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  newProjectSchema,
  projectChangeSchema,
  projectImageSchema,
  type Project,
} from '@driftline/shared';
import { requireUser } from '../../auth.js';
import { workspaceIdFrom } from '../access.js';
import {
  changeImage,
  changeProject,
  createProject,
  deleteProject,
  listProjects,
} from './service.js';

export async function projectRoutes(app: FastifyInstance) {
  app.get('/api/workspaces/:id/projects', async (request, reply): Promise<Project[]> => {
    const user = await requireUser(request, reply);
    return listProjects(user.id, workspaceIdFrom(request));
  });

  app.post('/api/workspaces/:id/projects', async (request, reply): Promise<Project> => {
    const user = await requireUser(request, reply);
    const project = newProjectSchema.parse(request.body);
    const actor = { userId: user.id, requestId: request.id };
    reply.status(201);
    return createProject(actor, workspaceIdFrom(request), project);
  });

  app.patch('/api/workspaces/:id/projects/:projectId', async (request, reply) => {
    const user = await requireUser(request, reply);
    const change = projectChangeSchema.parse(request.body);
    const actor = { userId: user.id, requestId: request.id };
    await changeProject(actor, workspaceIdFrom(request), projectIdFrom(request), change);
    return reply.status(204).send();
  });

  app.put('/api/workspaces/:id/projects/:projectId/image', async (request, reply) => {
    const user = await requireUser(request, reply);
    const { image } = projectImageSchema.parse(request.body);
    const actor = { userId: user.id, requestId: request.id };
    await changeImage(actor, workspaceIdFrom(request), projectIdFrom(request), image);
    return reply.status(204).send();
  });

  app.delete('/api/workspaces/:id/projects/:projectId', async (request, reply) => {
    const user = await requireUser(request, reply);
    const actor = { userId: user.id, requestId: request.id };
    await deleteProject(actor, workspaceIdFrom(request), projectIdFrom(request));
    return reply.status(204).send();
  });
}

export function projectIdFrom(request: FastifyRequest): string {
  return z.object({ projectId: z.uuid() }).parse(request.params).projectId;
}
