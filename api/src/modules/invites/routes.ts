import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  inviteTokenSchema,
  newInviteSchema,
  type Invite,
  type InvitePreview,
  type Workspace,
} from '@driftline/shared';
import { requireUser } from '../../auth.js';
import { workspaceIdFrom } from '../access.js';
import { acceptInvite, createInvite, listInvites, previewInvite, revokeInvite } from './service.js';

export async function inviteRoutes(app: FastifyInstance) {
  app.get('/api/workspaces/:id/invites', async (request, reply): Promise<Invite[]> => {
    const user = await requireUser(request, reply);
    return listInvites(user.id, workspaceIdFrom(request));
  });

  app.post('/api/workspaces/:id/invites', async (request, reply): Promise<{ token: string }> => {
    const user = await requireUser(request, reply);
    const invite = newInviteSchema.parse(request.body);
    const actor = { userId: user.id, requestId: request.id };
    reply.status(201);
    return createInvite(actor, workspaceIdFrom(request), invite);
  });

  app.delete('/api/workspaces/:id/invites/:inviteId', async (request, reply) => {
    const user = await requireUser(request, reply);
    const { inviteId } = z.object({ inviteId: z.uuid() }).parse(request.params);
    const actor = { userId: user.id, requestId: request.id };
    await revokeInvite(actor, workspaceIdFrom(request), inviteId);
    return reply.status(204).send();
  });

  // These two take the token in the body, not in the address, because addresses
  // end up in server logs.
  app.post('/api/invites/preview', async (request): Promise<InvitePreview> => {
    const { token } = inviteTokenSchema.parse(request.body);
    return previewInvite(token);
  });

  app.post('/api/invites/accept', async (request, reply): Promise<Workspace> => {
    const user = await requireUser(request, reply);
    const { token } = inviteTokenSchema.parse(request.body);
    return acceptInvite(user, request.id, token);
  });
}
