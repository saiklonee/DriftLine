import { randomInt, randomUUID } from 'node:crypto';
import type { Role, Workspace } from '@driftline/shared';
import { expect } from 'vitest';
import { buildApp } from '../build-app.js';
import { appPool, rawSql } from './raw-sql.js';

// Sends real HTTP requests through the whole API, with real sign-ups.

const app = buildApp();

/** Every route of the API, such as "GET /api/me". Filled once the first request is sent. */
export const routes: string[] = [];
app.addHook('onRoute', ({ method, url }) => {
  for (const name of [method].flat()) routes.push(`${name} ${url}`);
});
const ORIGIN = 'http://localhost:5173';
export const PASSWORD = 'correct horse battery';

export type Person = { id: string; name: string; email: string; cookie: string };
export type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
/** A real picture of one pixel. */
export const PICTURE =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

export function send(
  method: Method,
  url: string,
  cookie = '',
  body?: object,
  // A new address each time, so the login limit does not stop the other tests.
  { origin = ORIGIN, address = randomAddress() } = {},
) {
  const headers = { cookie, origin, 'x-forwarded-for': address };
  return app.inject({ method, url, headers, payload: body });
}

export function randomAddress() {
  return `10.${randomInt(256)}.${randomInt(256)}.${randomInt(256)}`;
}

function cookieFrom(response: Awaited<ReturnType<typeof send>>) {
  return response.cookies
    .map(({ name, value }) => `${name}=${encodeURIComponent(value)}`)
    .join('; ');
}

export async function signUp(
  name: string,
  email = `${randomUUID()}@test.invalid`,
): Promise<Person> {
  const response = await send('POST', '/api/auth/sign-up/email', '', {
    name,
    email,
    password: PASSWORD,
  });
  expect(response.statusCode).toBe(200);
  return { id: response.json().user.id, name, email, cookie: cookieFrom(response) };
}

export async function create(person: Person, name: string): Promise<Workspace> {
  const response = await send('POST', '/api/workspaces', person.cookie, { name });
  expect(response.statusCode).toBe(201);
  return response.json();
}

/** Adds a member with SQL, for tests that are not about invites. */
export async function addMember(workspace: Workspace, owner: Person, person: Person, role: Role) {
  await rawSql(
    { userId: owner.id, workspaceId: workspace.id },
    'INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, $3)',
    [workspace.id, person.id, role],
  );
}

export async function closeAll() {
  await app.close();
  await appPool.end();
}
