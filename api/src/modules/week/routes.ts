import type { FastifyInstance } from 'fastify';
import { weekQuerySchema, type ProjectWeek } from '@driftline/shared';
import { requireUser } from '../../auth.js';
import { workspaceIdFrom } from '../access.js';
import { readWeek } from './service.js';

export async function weekRoutes(app: FastifyInstance) {
  app.get('/api/workspaces/:id/week', async (request, reply): Promise<ProjectWeek[]> => {
    const user = await requireUser(request, reply);
    return readWeek(user.id, workspaceIdFrom(request), weekQuerySchema.parse(request.query));
  });
}
