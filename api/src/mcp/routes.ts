import {
  createMcpHandler,
  getOAuthProtectedResourceMetadataUrl,
  OAuthError,
  OAuthErrorCode,
  requireBearerAuth,
} from '@modelcontextprotocol/server';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { passOn, readAppToken, toWebRequest } from '../auth.js';
import { MCP_ADDRESS, MCP_SCOPE } from './login.js';
import { createServer } from './server.js';

// MCP is the language in which Claude and other AI apps use a service. The app sends
// "which tools do you have?" or "use this tool" as JSON, and gets the answer as JSON.

/** Refuses a question without a good token, and tells the app where people can log in. */
const checkToken = requireBearerAuth({
  verifier: {
    async verifyAccessToken(token) {
      const app = await readAppToken(token);
      if (!app) throw new OAuthError(OAuthErrorCode.InvalidToken, 'Connect Driftline again.');
      const { userId, appName, clientId, scopes, expiresAt } = app;
      return { token, clientId, scopes, expiresAt, extra: { userId, appName } };
    },
  },
  requiredScopes: [MCP_SCOPE],
  resourceMetadataUrl: getOAuthProtectedResourceMetadataUrl(new URL(MCP_ADDRESS)),
});

export async function mcpRoutes(app: FastifyInstance) {
  // The library reads the body itself.
  app.removeAllContentTypeParsers();
  app.addContentTypeParser(
    '*',
    { parseAs: 'string' },
    async (_request: FastifyRequest, body: string) => body,
  );

  app.route({
    method: ['GET', 'POST', 'DELETE'],
    url: '/api/mcp',
    config: { isFromAnywhere: true },
    async handler(request, reply) {
      const question = toWebRequest(request, request.body as string | undefined);
      const token = await checkToken(question);
      if (token instanceof Response) return passOn(token, reply);

      const { userId, appName } = token.extra as { userId: string; appName: string };
      const caller = { userId, appName, requestId: request.id, log: request.log };
      // Each question gets a server of its own, so no two people can ever share one.
      const { fetch } = createMcpHandler(() => createServer(caller), {
        // The answer is sent at once and in one piece. Nothing here needs an open line.
        responseMode: 'json',
        maxSubscriptions: 0,
        logger: request.log,
      });
      return passOn(await fetch(question, { authInfo: token }), reply);
    },
  });

  // Here an app reads who gives out the tokens for this address.
  app.get('/.well-known/oauth-protected-resource/api/mcp', async () => ({
    resource: MCP_ADDRESS,
    resource_name: 'Driftline',
    authorization_servers: [`${process.env.BETTER_AUTH_URL}/api/auth`],
    scopes_supported: [MCP_SCOPE, 'offline_access'],
    bearer_methods_supported: ['header'],
  }));
}
