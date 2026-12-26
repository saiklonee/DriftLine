import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { GithubSetting, PullRequest } from '@driftline/shared';
import { requireUser } from '../../auth.js';
import { findConnection } from '../../db/withWorkspace.js';
import { HttpError } from '../../errors.js';
import { workspaceIdFrom } from '../access.js';
import { projectIdFrom } from '../projects/routes.js';
import { taskIdFrom } from '../tasks/routes.js';
import { readNews } from './news.js';
import {
  connectProject,
  disconnectProject,
  listPullRequests,
  readConnection,
  receiveNews,
} from './service.js';
import { isSigned } from './signature.js';

export async function githubRoutes(app: FastifyInstance) {
  const path = '/api/workspaces/:id/projects/:projectId/github';

  app.get(path, async (request, reply): Promise<GithubSetting> => {
    const user = await requireUser(request, reply);
    return readConnection(user.id, workspaceIdFrom(request), projectIdFrom(request));
  });

  app.post(path, async (request, reply) => {
    const user = await requireUser(request, reply);
    const actor = { userId: user.id, requestId: request.id };
    await connectProject(actor, workspaceIdFrom(request), projectIdFrom(request));
    return reply.status(204).send();
  });

  app.delete(path, async (request, reply) => {
    const user = await requireUser(request, reply);
    const actor = { userId: user.id, requestId: request.id };
    await disconnectProject(actor, workspaceIdFrom(request), projectIdFrom(request));
    return reply.status(204).send();
  });

  app.get(
    '/api/workspaces/:id/tasks/:taskId/pull-requests',
    async (request, reply): Promise<PullRequest[]> => {
      const user = await requireUser(request, reply);
      return listPullRequests(user.id, workspaceIdFrom(request), taskIdFrom(request));
    },
  );
}

/** Where GitHub calls. It has no login, and is protected by a signature instead. */
export async function githubHook(app: FastifyInstance) {
  // The signature is about the exact bytes, so nothing may read the body as JSON first.
  // This counts only for the route in this function.
  app.removeAllContentTypeParsers();
  app.addContentTypeParser(
    '*',
    { parseAs: 'buffer' },
    async (_request: FastifyRequest, body: Buffer) => body,
  );

  app.post(
    '/api/hooks/github/:connectionId',
    { config: { isFromAnywhere: true } },
    async (request, reply) => {
      const { connectionId } = z.object({ connectionId: z.uuid() }).parse(request.params);
      const signature = String(request.headers['x-hub-signature-256'] ?? '');
      const body = Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0);
      if (!isSigned(connectionId, body, signature)) {
        throw new HttpError(401, 'The signature is wrong. Check the secret of this webhook.');
      }
      const connection = await findConnection(connectionId);
      if (!connection) throw new HttpError(404, 'This project is not connected any more.');

      const payload = readPayload(request.headers['content-type'], body);
      const news = readNews(request.headers['x-github-event'], payload);
      if (news) await receiveNews(connection, request.id, news);
      return reply.status(204).send();
    },
  );
}

/** GitHub sends JSON, or a form with that JSON in one field. Both can be chosen there. */
function readPayload(contentType: string | undefined, body: Buffer): unknown {
  const text = body.toString('utf8');
  const isForm = contentType?.startsWith('application/x-www-form-urlencoded');
  try {
    return JSON.parse(isForm ? (new URLSearchParams(text).get('payload') ?? '') : text);
  } catch {
    throw new HttpError(400, 'This is not JSON.');
  }
}

declare module 'fastify' {
  interface FastifyContextConfig {
    /** The route accepts changes that do not come from our own website. */
    isFromAnywhere?: boolean;
  }
}
