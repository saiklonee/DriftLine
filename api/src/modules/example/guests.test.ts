import type { Workspace } from '@driftline/shared';
import { afterAll, describe, expect, it } from 'vitest';
import { closeAll, randomAddress, send } from '../../test/http.js';

// People who look around without an account, such as recruiters.

afterAll(closeAll);

async function enterAsGuest(address = randomAddress()) {
  const response = await send('POST', '/api/auth/sign-in/anonymous', '', {}, { address });
  expect(response.statusCode, response.body).toBe(200);
  const cookie = response.cookies
    .map(({ name, value }) => `${name}=${encodeURIComponent(value)}`)
    .join('; ');
  return cookie;
}

describe('a guest', () => {
  it('needs no email or password, and is known as a guest', async () => {
    const guest = await enterAsGuest();
    const me = await send('GET', '/api/me', guest);
    expect(me.json()).toMatchObject({ name: 'Guest', isGuest: true });
  });

  it('gets a filled example workspace of their own', async () => {
    const guest = await enterAsGuest();
    const response = await send('POST', '/api/example-workspace', guest);
    expect(response.statusCode, response.body).toBe(201);
    const workspace: Workspace = response.json();
    expect(workspace.role).toBe('owner');
    // Nobody else sees it, another guest neither.
    const other = await enterAsGuest();
    expect((await send('GET', `/api/workspaces/${workspace.id}`, other)).statusCode).toBe(404);
  });

  it('cannot turn on the AI or invite people, because those cost money or send emails', async () => {
    const guest = await enterAsGuest();
    const workspace: Workspace = (await send('POST', '/api/workspaces', guest, { name: 'Mine' })).json();
    const ai = await send('PUT', `/api/workspaces/${workspace.id}/ai`, guest, { isEnabled: true });
    expect(ai.statusCode).toBe(403);
    const invite = { email: 'someone@test.invalid', role: 'member', customRoleId: null };
    const invited = await send('POST', `/api/workspaces/${workspace.id}/invites`, guest, invite);
    expect(invited.statusCode).toBe(403);
  });

  it('can only be made five times a minute from one address', async () => {
    const address = randomAddress();
    for (let count = 0; count < 5; count += 1) await enterAsGuest(address);
    const sixth = await send('POST', '/api/auth/sign-in/anonymous', '', {}, { address });
    expect(sixth.statusCode).toBe(429);
  });
});

it('people with an account are no guests', async () => {
  const response = await send('POST', '/api/auth/sign-up/email', '', {
    name: 'Mia',
    email: `mia-${Date.now()}@test.invalid`,
    password: 'correct horse battery',
  });
  const cookie = response.cookies.map(({ name, value }) => `${name}=${value}`).join('; ');
  expect((await send('GET', '/api/me', cookie)).json()).toMatchObject({ isGuest: false });
});
