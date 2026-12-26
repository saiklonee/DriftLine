import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  newDependencySchema,
  newTaskSchema,
  taskChangeSchema,
  taskMoveSchema,
  taskSearchSchema,
  type FoundTask,
  type Task,
} from '@driftline/shared';
import { requireUser } from '../../auth.js';
import { workspaceIdFrom } from '../access.js';
import { projectIdFrom } from '../projects/routes.js';
import { addDependency, removeDependency } from './dependencies.js';
import {
  changeTask,
  createTask,
  deleteTask,
  listTasks,
  moveTask,
  searchTasks,
} from './service.js';

// Every member may do all of this, so there is no role to check.
export async function taskRoutes(app: FastifyInstance) {
  app.get('/api/workspaces/:id/tasks', async (request, reply): Promise<FoundTask[]> => {
    const user = await requireUser(request, reply);
    const { q } = taskSearchSchema.parse(request.query);
    return searchTasks(user.id, workspaceIdFrom(request), q);
  });

  app.get('/api/workspaces/:id/projects/:projectId/tasks', async (request, reply) => {
    const user = await requireUser(request, reply);
    return listTasks(user.id, workspaceIdFrom(request), projectIdFrom(request));
  });

  app.post(
    '/api/workspaces/:id/projects/:projectId/tasks',
    async (request, reply): Promise<Task> => {
      const user = await requireUser(request, reply);
      const task = newTaskSchema.parse(request.body);
      const actor = { userId: user.id, requestId: request.id };
      reply.status(201);
      return createTask(actor, workspaceIdFrom(request), projectIdFrom(request), task);
    },
  );

  app.patch('/api/workspaces/:id/tasks/:taskId', async (request, reply) => {
    const user = await requireUser(request, reply);
    const change = taskChangeSchema.parse(request.body);
    const actor = { userId: user.id, requestId: request.id };
    await changeTask(actor, workspaceIdFrom(request), taskIdFrom(request), change);
    return reply.status(204).send();
  });

  app.post('/api/workspaces/:id/tasks/:taskId/move', async (request, reply) => {
    const user = await requireUser(request, reply);
    const move = taskMoveSchema.parse(request.body);
    const actor = { userId: user.id, requestId: request.id };
    await moveTask(actor, workspaceIdFrom(request), taskIdFrom(request), move);
    return reply.status(204).send();
  });

  app.delete('/api/workspaces/:id/tasks/:taskId', async (request, reply) => {
    const user = await requireUser(request, reply);
    const actor = { userId: user.id, requestId: request.id };
    await deleteTask(actor, workspaceIdFrom(request), taskIdFrom(request));
    return reply.status(204).send();
  });

  app.post('/api/workspaces/:id/tasks/:taskId/dependencies', async (request, reply) => {
    const user = await requireUser(request, reply);
    const { dependsOnId } = newDependencySchema.parse(request.body);
    const actor = { userId: user.id, requestId: request.id };
    await addDependency(actor, workspaceIdFrom(request), taskIdFrom(request), dependsOnId);
    return reply.status(204).send();
  });

  app.delete(
    '/api/workspaces/:id/tasks/:taskId/dependencies/:dependsOnId',
    async (request, reply) => {
      const user = await requireUser(request, reply);
      const { dependsOnId } = newDependencySchema.parse(request.params);
      const actor = { userId: user.id, requestId: request.id };
      await removeDependency(actor, workspaceIdFrom(request), taskIdFrom(request), dependsOnId);
      return reply.status(204).send();
    },
  );
}

export function taskIdFrom(request: FastifyRequest): string {
  return z.object({ taskId: z.uuid() }).parse(request.params).taskId;
}
