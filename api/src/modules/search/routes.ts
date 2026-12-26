import type { FastifyInstance } from 'fastify';
import {
  searchQuerySchema,
  similarQuerySchema,
  type FoundList,
  type SimilarTask,
} from '@driftline/shared';
import { requireUser } from '../../auth.js';
import { fillSearchLater } from '../../search/fill.js';
import { workspaceIdFrom } from '../access.js';
import { projectIdFrom } from '../projects/routes.js';
import { findSimilarTasks, search } from './service.js';

export async function searchRoutes(app: FastifyInstance) {
  app.get('/api/workspaces/:id/search', async (request, reply): Promise<FoundList> => {
    const user = await requireUser(request, reply);
    const { q } = searchQuerySchema.parse(request.query);
    const workspaceId = workspaceIdFrom(request);
    const found = await search(user.id, workspaceId, q, request.log);
    // Goes on where a crash stopped it. Usually there is nothing to do.
    fillSearchLater(user.id, workspaceId, request.log);
    return found;
  });

  app.get(
    '/api/workspaces/:id/projects/:projectId/similar-tasks',
    async (request, reply): Promise<SimilarTask[]> => {
      const user = await requireUser(request, reply);
      const { title } = similarQuerySchema.parse(request.query);
      const [workspaceId, projectId] = [workspaceIdFrom(request), projectIdFrom(request)];
      return findSimilarTasks(user.id, workspaceId, projectId, title, request.log);
    },
  );
}
