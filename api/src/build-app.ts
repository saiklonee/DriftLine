import { randomUUID } from 'node:crypto';
import websocket from '@fastify/websocket';
import Fastify, { type FastifyServerOptions } from 'fastify';
import type { Features, Health } from '@driftline/shared';
import { appLoginRoutes, authRoutes } from './auth.js';
import { isEmailReady } from './email/provider.js';
import { handleError, HttpError } from './errors.js';
import { liveRoutes } from './live/routes.js';
import { mcpRoutes } from './mcp/routes.js';
import { auditRoutes } from './modules/audit/routes.js';
import { commentRoutes } from './modules/comments/routes.js';
import { calendarRoutes } from './modules/calendar/routes.js';
import { connectionRoutes } from './modules/connections/routes.js';
import { documentRoutes, fileRoutes, recordingRoutes } from './modules/documents/routes.js';
import { exampleRoutes } from './modules/example/routes.js';
import { githubHook, githubRoutes } from './modules/github/routes.js';
import { inviteRoutes } from './modules/invites/routes.js';
import { memberRoutes } from './modules/members/routes.js';
import { messageRoutes } from './modules/messages/routes.js';
import { projectRoutes } from './modules/projects/routes.js';
import { roleRoutes } from './modules/roles/routes.js';
import { riskRoutes } from './modules/risk/routes.js';
import { fillSearchAfterChanges } from './modules/search/fill-after-changes.js';
import { searchRoutes } from './modules/search/routes.js';
import { suggestionRoutes } from './modules/suggestions/routes.js';
import { taskRoutes } from './modules/tasks/routes.js';
import { weekRoutes } from './modules/week/routes.js';
import { workspaceRoutes } from './modules/workspaces/routes.js';

// Builds the app without starting it, so tests can send requests to it
// without opening a network port. It is not called app.ts, because Vercel would
// then mistake it for the file that starts the server (index.ts).
export function buildApp(options: FastifyServerOptions = {}) {
  // The request id is saved in the audit log, so it must never repeat.
  const app = Fastify({ genReqId: () => randomUUID(), ...options });

  app.setErrorHandler(handleError);

  // Stops another website from sending a change with this user's cookie (CSRF).
  // Browsers add the Origin header themselves, and a page cannot fake it. A live
  // connection starts as a GET, but another website could then read what we send.
  app.addHook('onRequest', async (request) => {
    // Only for GitHub, which signs what it sends (see modules/github/routes.ts), and for
    // connected apps, which send a token. Neither of them uses a cookie.
    if (request.routeOptions.config.isFromAnywhere) return;
    const isRead = request.method === 'GET' || request.method === 'HEAD';
    const changesNothing = isRead && !request.headers.upgrade;
    if (!changesNothing && request.headers.origin !== process.env.BETTER_AUTH_URL) {
      throw new HttpError(403, 'This request did not come from Driftline.');
    }
  });

  app.decorateRequest('userId', ''); // set by requireUser
  app.addHook('onSend', fillSearchAfterChanges);

  app.get('/api/health', async (): Promise<Health> => {
    return { status: 'ok', service: 'api' };
  });
  app.get('/api/features', async (): Promise<Features> => {
    return { canSendEmail: isEmailReady() };
  });

  app.register(authRoutes);
  app.register(appLoginRoutes);
  app.register(connectionRoutes);
  app.register(mcpRoutes);
  app.register(workspaceRoutes);
  app.register(exampleRoutes);
  app.register(memberRoutes);
  app.register(inviteRoutes);
  app.register(roleRoutes);
  app.register(projectRoutes);
  app.register(taskRoutes);
  app.register(commentRoutes);
  app.register(messageRoutes);
  app.register(documentRoutes);
  app.register(recordingRoutes);
  app.register(fileRoutes);
  app.register(searchRoutes);
  app.register(riskRoutes);
  app.register(weekRoutes);
  app.register(suggestionRoutes);
  app.register(githubRoutes);
  app.register(githubHook);
  app.register(calendarRoutes);
  app.register(auditRoutes);
  // A browser only ever says which project it shows, so 1 KB is plenty.
  app.register(websocket, { options: { maxPayload: 1024 } });
  app.register(liveRoutes);

  return app;
}
