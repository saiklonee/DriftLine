import { randomUUID } from 'node:crypto';
import Fastify, { type FastifyServerOptions } from 'fastify';
import type { Health } from '@driftline/shared';
import { authRoutes } from './auth.js';
import { handleError, HttpError } from './errors.js';
import { auditRoutes } from './modules/audit/routes.js';
import { inviteRoutes } from './modules/invites/routes.js';
import { memberRoutes } from './modules/members/routes.js';
import { projectRoutes } from './modules/projects/routes.js';
import { workspaceRoutes } from './modules/workspaces/routes.js';

// Builds the app without starting it, so tests can send requests to it
// without opening a network port. It is not called app.ts, because Vercel would
// then mistake it for the file that starts the server (index.ts).
export function buildApp(options: FastifyServerOptions = {}) {
  // The request id is saved in the audit log, so it must never repeat.
  const app = Fastify({ genReqId: () => randomUUID(), ...options });

  app.setErrorHandler(handleError);

  // Stops another website from sending a change with this user's cookie (CSRF).
  // Browsers add the Origin header themselves, and a page cannot fake it.
  app.addHook('onRequest', async (request) => {
    const changesNothing = request.method === 'GET' || request.method === 'HEAD';
    if (!changesNothing && request.headers.origin !== process.env.BETTER_AUTH_URL) {
      throw new HttpError(403, 'This request did not come from Driftline.');
    }
  });

  app.get('/api/health', async (): Promise<Health> => {
    return { status: 'ok', service: 'api' };
  });

  app.register(authRoutes);
  app.register(workspaceRoutes);
  app.register(memberRoutes);
  app.register(inviteRoutes);
  app.register(projectRoutes);
  app.register(auditRoutes);

  return app;
}
