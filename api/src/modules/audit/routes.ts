import type { FastifyInstance } from 'fastify';
import { auditQuerySchema, type AuditPage } from '@driftline/shared';
import { requireUser } from '../../auth.js';
import { workspaceIdFrom } from '../access.js';
import { listAudit } from './service.js';

export async function auditRoutes(app: FastifyInstance) {
  app.get('/api/workspaces/:id/audit', async (request, reply): Promise<AuditPage> => {
    const user = await requireUser(request, reply);
    const { before } = auditQuerySchema.parse(request.query);
    return listAudit(user.id, workspaceIdFrom(request), before);
  });
}
