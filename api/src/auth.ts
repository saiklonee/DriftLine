import { betterAuth } from 'better-auth';
import { APIError } from 'better-auth/api';
import { fromNodeHeaders } from 'better-auth/node';
import { waitUntil } from '@vercel/functions';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { profileSchema, type CurrentUser, type Profile } from '@driftline/shared';
import { authDatabase } from './db/withWorkspace.js';
import { describeError, withoutValues } from './describe-error.js';
import { resetEmail } from './email/emails.js';
import { isEmailReady, sendEmail } from './email/provider.js';
import { HttpError } from './errors.js';

// Better Auth hashes passwords, creates sessions and sets the session cookie.
// It reads BETTER_AUTH_SECRET and BETTER_AUTH_URL from the environment.
const auth = betterAuth({
  database: authDatabase,
  emailAndPassword: {
    enabled: true,
    // Whoever knew the old password is logged out everywhere.
    revokeSessionsOnPasswordReset: true,
    // Without an email service, Better Auth refuses to start a reset.
    sendResetPassword: isEmailReady() ? sendResetPassword : undefined,
  },
  // Only a hash of the reset code is saved, like the token of an invite.
  verification: { storeIdentifier: 'hashed' },
  // Sends the email after the answer. Waiting for it would take longer when the account
  // exists, and so tell a stranger who has one.
  advanced: { backgroundTasks: { handler: waitUntil } },
  // Its own log would print the session code when the database cannot be reached.
  logger: {
    log(level, message, ...details) {
      const errors = details.filter((detail) => detail instanceof Error).map(describeError);
      console[level]('[Better Auth]', withoutValues(message), ...errors);
    },
  },
  // Better Auth would save any text as a name or photo, so check them ourselves.
  databaseHooks: {
    user: {
      create: { before: checkProfile },
      update: { before: checkProfile },
    },
  },
  // Slows down password guessing: five tries a minute from one internet address.
  // Live, there can be several copies of this server, so they count together in
  // the database. By default the limit is only on in production. Turning it on
  // everywhere means the tests check the same rules that run live.
  rateLimit: {
    enabled: true,
    storage: 'database',
    customRules: {
      '/sign-in/email': { window: 60, max: 5 },
      '/sign-up/email': { window: 60, max: 5 },
    },
  },
});

/** The code stands behind a #, which browsers do not send, so no server log ever has it. */
async function sendResetPassword({ user, token }: { user: { email: string }; token: string }) {
  const link = `${process.env.BETTER_AUTH_URL}/reset-password#${token}`;
  await sendEmail(resetEmail(user.email, link));
}

async function checkProfile(user: Profile) {
  const result = profileSchema.safeParse(user);
  if (!result.success) {
    throw new APIError('BAD_REQUEST', { message: result.error.issues[0]?.message });
  }
  return { data: result.data }; // saved instead of what was sent: no spaces around the name
}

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

declare module 'fastify' {
  interface FastifyRequest {
    /** Who is logged in. Empty until `requireUser` has checked it. */
    userId: string;
  }
}

/**
 * Check 1 of every protected route: is someone logged in? If not, 401.
 * A live connection has no `reply`, because its answer cannot carry a cookie.
 */
export async function requireUser(
  request: FastifyRequest,
  reply?: FastifyReply,
): Promise<CurrentUser> {
  const { headers, response: session } = await auth.api.getSession({
    headers: fromNodeHeaders(request.headers),
    // Do not use up today's extension when we cannot send the fresh cookie.
    query: { disableRefresh: !reply },
    returnHeaders: true,
  });
  if (!session) throw new HttpError(401, 'Log in to continue.');

  // About once a day Better Auth extends the session and sends a fresh cookie.
  // Pass it on, or active people would be logged out after a week.
  const cookies = headers.getSetCookie();
  if (cookies.length > 0) reply?.header('set-cookie', cookies);

  const { id, name, email, image } = session.user;
  request.userId = id;
  return { id, name, email, image: image ?? null };
}
