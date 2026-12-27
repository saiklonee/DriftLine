import { createHash, randomBytes } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { fillNameAndPassword } from './people.js';

// Someone adds Driftline in Claude, has no account yet, and later disconnects it again. The
// test plays Claude. What Claude can do then is tested in api/src/mcp/mcp.test.ts.

test.use({ extraHTTPHeaders: { 'x-forwarded-for': '192.0.2.9' } });

test('a new person connects Claude and disconnects it again', async ({ page, request, baseURL }) => {
  const callback = 'https://claude.ai/api/mcp/auth_callback';
  // Claude itself is not part of this test, so its page is an empty one.
  await page.route('https://claude.ai/**', (route) => route.fulfill({ body: 'Back in Claude' }));

  const registered = await request.post('/api/auth/oauth2/register', {
    data: {
      client_name: 'Claude',
      redirect_uris: [callback],
      token_endpoint_auth_method: 'none',
      grant_types: ['authorization_code', 'refresh_token'],
      scope: 'driftline offline_access',
    },
  });
  const { client_id: clientId } = await registered.json();
  const verifier = randomBytes(32).toString('base64url');
  const question = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: callback,
    scope: 'driftline offline_access',
    state: 'abc',
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
    resource: `${baseURL}/api/mcp`,
  });
  await page.goto(`/api/auth/oauth2/authorize?${question}`);

  await page.getByRole('link', { name: 'Create an account' }).click();
  await page.getByLabel('Email').fill(`cleo-${Date.now()}@example.com`);
  await fillNameAndPassword(page, 'Cleo Connects');
  await page.getByRole('button', { name: 'Create account' }).click();

  // Three page loads in a row: the sign-up, the login service, and the page that asks.
  const allowPage = page.getByRole('heading', { name: 'Connect Claude to Driftline?' });
  await expect(allowPage).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('claude.ai')).toBeVisible();
  await page.getByRole('button', { name: 'Allow' }).click();
  await expect(page.getByText('Back in Claude')).toBeVisible();

  const code = new URL(page.url()).searchParams.get('code')!;
  const answer = await request.post('/api/auth/oauth2/token', {
    form: {
      grant_type: 'authorization_code',
      client_id: clientId,
      code,
      redirect_uri: callback,
      code_verifier: verifier,
      resource: `${baseURL}/api/mcp`,
    },
  });
  expect(answer.status()).toBe(200);

  await page.goto('/');
  await page.getByRole('button', { name: /Cleo Connects/ }).click();
  await page.getByRole('menuitem', { name: 'Connect Claude' }).click();
  await page.getByRole('button', { name: /^Disconnect Claude/ }).click();
  await expect(page.getByText('Nothing yet.')).toBeVisible();
});
