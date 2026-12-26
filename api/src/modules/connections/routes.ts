import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { ConnectionList } from '@driftline/shared';
import { requireUser } from '../../auth.js';
import { MCP_ADDRESS } from '../../mcp/login.js';
import { disconnect, listConnections } from './service.js';

/** Each of these is about your own apps. Nobody else sees or changes them, not even an owner. */
export async function connectionRoutes(app: FastifyInstance) {
  app.get('/api/connections', async (request, reply): Promise<ConnectionList> => {
    const user = await requireUser(request, reply);
    return { address: MCP_ADDRESS, connections: await listConnections(user.id) };
  });

  app.delete('/api/connections/:connectionId', async (request, reply) => {
    const user = await requireUser(request, reply);
    const { connectionId } = z.object({ connectionId: z.string() }).parse(request.params);
    await disconnect(user.id, connectionId);
    return reply.status(204).send();
  });
}
