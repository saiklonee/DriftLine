import { betterAuth } from 'better-auth';
import { fromNodeHeaders } from 'better-auth/node';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { CurrentUser } from '@driftline/shared';
import { authDatabase } from './db/withWorkspace.js';
import { HttpError } from './errors.js';

// Better Auth hashes passwords, creates sessions and sets the session cookie.
// It reads BETTER_AUTH_SECRET and BETTER_AUTH_URL from the environment.
const auth = betterAuth({
  database: authDatabase,
  emailAndPassword: { enabled: true },
});

/** Hands every /api/auth/* request (sign up, log in, log out) to Better Auth. */
export async function authRoutes(app: FastifyInstance) {
  app.route({
    method: ['GET', 'POST'],
    url: '/api/auth/*',
    async handler(request, reply) {
      // Better Auth speaks the web's standard Request and Response, not Fastify's.
      const response = await auth.handler(
        new Request(new URL(request.url, process.env.BETTER_AUTH_URL), {
          method: request.method,
          headers: fromNodeHeaders(request.headers),
          body: request.body ? JSON.stringify(request.body) : undefined,
        }),
      );
      reply.status(response.status);
      response.headers.forEach((value, name) => reply.header(name, value));
      return reply.send(await response.text());
    },
  });

  app.get('/api/me', async (request, reply): Promise<CurrentUser> => {
    return requireUser(request, reply);
  });
}

/** Check 1 of every protected route: is someone logged in? If not, 401. */
export async function requireUser(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<CurrentUser> {
  const { headers, response: session } = await auth.api.getSession({
    headers: fromNodeHeaders(request.headers),
    returnHeaders: true,
  });
  if (!session) throw new HttpError(401, 'Log in to continue.');

  // About once a day Better Auth extends the session and sends a fresh cookie.
  // Pass it on, or active people would be logged out after a week.
  const cookies = headers.getSetCookie();
  if (cookies.length > 0) reply.header('set-cookie', cookies);

  const { id, name, email } = session.user;
  return { id, name, email };
}
