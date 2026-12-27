import { oauthProviderAuthServerMetadata } from '@better-auth/oauth-provider';
import { betterAuth } from 'better-auth';
import { anonymous } from 'better-auth/plugins';
import { APIError, isAPIError } from 'better-auth/api';
import { fromNodeHeaders } from 'better-auth/node';
import { waitUntil } from '@vercel/functions';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { profileSchema, type CurrentUser, type Profile } from '@driftline/shared';
import { authDatabase } from './db/withWorkspace.js';
import { describeError, withoutValues } from './describe-error.js';
import { resetEmail } from './email/emails.js';
import { isEmailReady, sendEmail } from './email/provider.js';
import { HttpError } from './errors.js';
import { appLogin, tokenCheck } from './mcp/login.js';
import { disconnectAll } from './modules/connections/service.js';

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
    // The same for the apps that they connected.
    onPasswordReset: ({ user }) => disconnectAll(user.id),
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
      '/sign-in/anonymous': { window: 60, max: 5 },
    },
  },
  // Lets people connect apps such as Claude with their account.
  plugins: [
    appLogin,
    tokenCheck,
    // People who only want to look around, such as recruiters, need no email or password.
    anonymous({
      generateName: () => 'Guest',
      // A real address can never end like this, so no email is ever sent to it.
      emailDomainName: 'guest.invalid',
      // Better Auth would delete a guest who signs up. Their name is in the audit log, so the
      // database refuses that. Signing up logs the guest out first instead (see the web app).
      disableDeleteAnonymousUser: true,
    }),
  ],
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
    handler: (request, reply) =>
      askBetterAuth(request, reply, request.body ? JSON.stringify(request.body) : undefined),
  });

  app.get('/api/me', async (request, reply): Promise<CurrentUser> => {
    return requireUser(request, reply);
  });
}

/** Where apps get their tokens. They call from their own servers, without any cookie. */
export async function appLoginRoutes(app: FastifyInstance) {
  // They send forms as well as JSON, so the body is passed on as it is.
  app.removeAllContentTypeParsers();
  app.addContentTypeParser(
    '*',
    { parseAs: 'string' },
    async (_request: FastifyRequest, body: string) => body,
  );

  for (const step of ['register', 'token', 'revoke']) {
    app.post(
      `/api/auth/oauth2/${step}`,
      { config: { isFromAnywhere: true } },
      (request, reply) => {
        // A cookie would mean that a browser was tricked into calling this.
        delete request.headers.cookie;
        return askBetterAuth(request, reply, request.body as string | undefined);
      },
    );
  }

  // Here apps read where the steps above are. The address is a rule of OAuth.
  const describe = oauthProviderAuthServerMetadata(auth);
  app.get('/.well-known/oauth-authorization-server/api/auth', async (request, reply) =>
    passOn(await describe(toWebRequest(request)), reply),
  );
}

async function askBetterAuth(request: FastifyRequest, reply: FastifyReply, body?: string) {
  return passOn(await auth.handler(toWebRequest(request, body)), reply);
}

// Better Auth speaks the web's standard Request and Response, not Fastify's.
export function toWebRequest(request: FastifyRequest, body?: string) {
  return new Request(new URL(request.url, process.env.BETTER_AUTH_URL), {
    method: request.method,
    headers: fromNodeHeaders(request.headers),
    body,
  });
}

export async function passOn(response: Response, reply: FastifyReply) {
  reply.status(response.status);
  response.headers.forEach((value, name) => reply.header(name, value));
  return reply.send(await response.text());
}

/** Who is behind the token that a connected app sent? Null when it does not work any more. */
export async function readAppToken(token: string) {
  try {
    const { userId, ...app } = await auth.api.readToken({ body: { token } });
    return userId ? { userId, ...app } : null;
  } catch (error) {
    if (isAPIError(error) && error.statusCode < 500) return null;
    throw error;
  }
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

  const { id, name, email, image, isAnonymous } = session.user;
  request.userId = id;
  return { id, name, email, image: image ?? null, isGuest: isAnonymous === true };
}

/** For what costs money or reaches other people: the AI, and invites by email. */
export function refuseGuests(user: CurrentUser) {
  if (user.isGuest) {
    throw new HttpError(403, 'Guests cannot do this. Create an account to use it with your team.');
  }
}
