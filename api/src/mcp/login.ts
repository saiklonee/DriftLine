import { getOAuthProviderApi, oauthProvider, type OAuthOptions } from '@better-auth/oauth-provider';
import { createAuthEndpoint } from 'better-auth/api';
import { z } from 'zod';

// How an app such as Claude gets into the account of a person, without ever seeing the
// password. This is OAuth 2.1, and the add-on of Better Auth does all of it:
//
// 1. The app registers itself, and sends the person to our website.
// 2. The person logs in there, and clicks "Allow".
// 3. The app gets a token. It sends it with every question, instead of a password.

/** The address that people give to Claude. Apps compare it letter by letter. */
export const MCP_ADDRESS = `${process.env.BETTER_AUTH_URL}/api/mcp`;

/** The one thing an app can ask for. What it may do then follows from the person's role. */
export const MCP_SCOPE = 'driftline';

const options = {
  loginPage: '/login',
  consentPage: '/connect',
  // "offline_access" lets an app get a new token when the old one ends after an hour.
  // Without it, people would have to connect again and again.
  scopes: [MCP_SCOPE, 'offline_access'],
  grantTypes: ['authorization_code', 'refresh_token'],
  // Every token is checked in the database each time. So when someone disconnects an app,
  // it is out at once, and not only when its token ends.
  disableJwtPlugin: true,
  resources: [{ identifier: MCP_ADDRESS, name: 'Driftline' }],
  enforcePerClientResources: false,
  // Apps introduce themselves. We cannot know all of them before, so a name is not proof.
  // The page where people click "Allow" shows where the app sends them back to.
  allowDynamicClientRegistration: true,
  allowUnauthenticatedClientRegistration: true,
  // Without these two, every person with an account could change the apps of others.
  clientPrivileges: () => false,
  resourcePrivileges: () => false,
  // Counted by internet address, and all people who use Claude come from the same few.
  rateLimit: {
    register: { window: 60, max: 30 },
    token: { window: 60, max: 120 },
    revoke: { window: 60, max: 120 },
  },
} satisfies OAuthOptions<string[]>;

export const appLogin = oauthProvider(options);

/**
 * Whose token is this, and which app sends it? Only our own code can call this, because it
 * has no address. It is a small plugin because the add-on needs Better Auth's context.
 */
export const tokenCheck = {
  id: 'token-check',
  endpoints: {
    readToken: createAuthEndpoint.serverOnly(
      { method: 'POST', body: z.object({ token: z.string() }) },
      async (context) => {
        const provider = getOAuthProviderApi(context, options);
        const token = await provider.requireActiveAccessToken(context.body.token);
        const client = await provider.getClient(String(token.client_id));
        return {
          userId: token.sub,
          clientId: String(token.client_id),
          expiresAt: token.exp,
          scopes: String(token.scope).split(' '),
          appName: nameOfApp(client?.name),
        };
      },
    ),
  },
};

const MOST_NAME_CHARACTERS = 40;

/** The app chose this name, so it can be missing, or as long as a book. */
export function nameOfApp(name: string | null | undefined) {
  const oneLine = (name ?? '').replace(/\s+/g, ' ').trim();
  return oneLine.slice(0, MOST_NAME_CHARACTERS) || 'An app';
}
