import 'fastify'; // Vercel looks for this import to recognise a Fastify app.
import { buildApp } from './build-app.js';
import { describeError } from './describe-error.js';

const app = buildApp({ logger: { serializers: { err: describeError } } });
const port = Number(process.env.PORT ?? 3000);

// No top-level await here: Vercel waits for this file to finish loading before
// it lets the server start, so awaiting listen() would block forever.
app.listen({ port, host: '0.0.0.0' }).catch((error: unknown) => {
  app.log.error(error);
  process.exit(1);
});
