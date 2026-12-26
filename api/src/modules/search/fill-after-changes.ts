import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { fillSearchLater } from '../../search/fill.js';

const inWorkspace = z.object({ id: z.uuid() });

/**
 * Runs before every answer is sent. After a change in a workspace, there may be new text
 * without an embedding. As one hook for all routes, no route can forget it.
 */
export async function fillSearchAfterChanges(request: FastifyRequest, reply: FastifyReply) {
  const isChange = request.method !== 'GET' && request.method !== 'HEAD';
  if (!isChange || reply.statusCode >= 300 || !request.userId) return;
  // Only the routes below /api/workspaces/:id have an id.
  const workspace = inWorkspace.safeParse(request.params).data;
  if (workspace) fillSearchLater(request.userId, workspace.id, request.log);
}
