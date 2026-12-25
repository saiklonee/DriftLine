import { healthSchema } from '@driftline/shared';
import { expect, test } from 'vitest';
import { buildApp } from './build-app.js';

test('GET /api/health matches the shared schema', async () => {
  const app = buildApp();

  const response = await app.inject({ method: 'GET', url: '/api/health' });

  expect(response.statusCode).toBe(200);
  expect(healthSchema.parse(response.json())).toEqual({ status: 'ok', service: 'api' });
});

test('an unknown route returns 404', async () => {
  const app = buildApp();

  const response = await app.inject({ method: 'GET', url: '/api/nope' });

  expect(response.statusCode).toBe(404);
});
