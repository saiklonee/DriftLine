import type { FastifyInstance } from 'fastify';
import type { Workspace } from '@driftline/shared';
import { requireUser } from '../../auth.js';
import { fillSearchLater } from '../../search/fill.js';
import { createExample } from './service.js';

export async function exampleRoutes(app: FastifyInstance) {
  app.post('/api/example-workspace', async (request, reply): Promise<Workspace> => {
    const user = await requireUser(request, reply);
    const workspace = await createExample(user, request.id);
    fillSearchLater(user.id, workspace.id, request.log);
    reply.status(201);
    return workspace;
  });
}
