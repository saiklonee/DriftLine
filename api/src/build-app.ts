import Fastify, { type FastifyServerOptions } from 'fastify';
import type { Health } from '@driftline/shared';

// Builds the app without starting it, so tests can send requests to it
// without opening a network port. It is not called app.ts, because Vercel would
// then mistake it for the file that starts the server (index.ts).
export function buildApp(options: FastifyServerOptions = {}) {
  const app = Fastify(options);

  app.get('/api/health', async (): Promise<Health> => {
    return { status: 'ok', service: 'api' };
  });

  return app;
}
