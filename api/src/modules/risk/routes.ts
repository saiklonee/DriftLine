import type { FastifyInstance } from 'fastify';
import { riskQuerySchema, type Risk } from '@driftline/shared';
import { requireUser } from '../../auth.js';
import { workspaceIdFrom } from '../access.js';
import { readRisk } from './service.js';

export async function riskRoutes(app: FastifyInstance) {
  app.get('/api/workspaces/:id/risk', async (request, reply): Promise<Risk> => {
    const user = await requireUser(request, reply);
    const { today } = riskQuerySchema.parse(request.query);
    return readRisk(user.id, workspaceIdFrom(request), today);
  });
}
