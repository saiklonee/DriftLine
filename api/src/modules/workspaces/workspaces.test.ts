import { randomInt, randomUUID } from 'node:crypto';
import type { Role, Workspace } from '@driftline/shared';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../../build-app.js';
import { appPool, rawSql } from '../../test/raw-sql.js';
import { toSlug } from './service.js';

// Sends real HTTP requests through the whole API, with real sign-ups.

const app = buildApp();
const ORIGIN = 'http://localhost:5173';
const PASSWORD = 'correct horse battery';

type Person = { id: string; email: string; cookie: string };
type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE';

function send(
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

function randomAddress() {
  return `10.${randomInt(256)}.${randomInt(256)}.${randomInt(256)}`;
}

function cookieFrom(response: Awaited<ReturnType<typeof send>>) {
  return response.cookies.map(({ name, value }) => `${name}=${encodeURIComponent(value)}`).join('; ');
}

async function signUp(name: string): Promise<Person> {
  const email = `${randomUUID()}@test.invalid`;
  const response = await send('POST', '/api/auth/sign-up/email', '', {
    name,
    email,
    password: PASSWORD,
  });
  expect(response.statusCode).toBe(200);
  return { id: response.json().user.id, email, cookie: cookieFrom(response) };
}

async function create(person: Person, name: string): Promise<Workspace> {
  const response = await send('POST', '/api/workspaces', person.cookie, { name });
  expect(response.statusCode).toBe(201);
  return response.json();
}

/** Invites are step 5, so until then tests add members with SQL. */
async function addMember(workspace: Workspace, owner: Person, person: Person, role: Role) {
  await rawSql(
    { userId: owner.id, workspaceId: workspace.id },
    'INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, $3)',
    [workspace.id, person.id, role],
  );
}

async function auditRows(workspace: Workspace) {
  const { rows } = await rawSql(
    { workspaceId: workspace.id },
    'SELECT action, actor_user_id, before, after, request_id FROM audit_log ORDER BY created_at',
  );
  return rows;
}

let sara: Person;
let lee: Person;

beforeAll(async () => {
  sara = await signUp('Sara');
  lee = await signUp('Lee');
});

afterAll(async () => {
  await app.close();
  await appPool.end();
});

describe('login', () => {
  it('returns the current user, without anything secret', async () => {
    const response = await send('GET', '/api/me', sara.cookie);
    expect(response.json()).toEqual({ id: sara.id, name: 'Sara', email: sara.email });
  });

  it('sets a cookie that scripts and other sites cannot use', async () => {
    const response = await send('POST', '/api/auth/sign-in/email', '', {
      email: sara.email,
      password: PASSWORD,
    });
    expect(response.statusCode).toBe(200);
    expect(response.cookies[0]).toMatchObject({ httpOnly: true, sameSite: 'Lax', path: '/' });
  });

  it('refuses a wrong password', async () => {
    const response = await send('POST', '/api/auth/sign-in/email', '', {
      email: sara.email,
      password: 'wrong password',
    });
    expect(response.statusCode).toBe(401);
    expect(response.cookies).toEqual([]);
  });

  it('stores a hash, never the password', async () => {
    const { rows } = await appPool.query('SELECT password FROM account WHERE user_id = $1', [sara.id]);
    expect(rows).toHaveLength(1);
    expect(rows[0].password).not.toContain(PASSWORD);
  });

  it('makes the old cookie useless after logging out', async () => {
    const person = await signUp('Leaving');
    expect((await send('GET', '/api/me', person.cookie)).statusCode).toBe(200);
    expect((await send('POST', '/api/auth/sign-out', person.cookie, {})).statusCode).toBe(200);
    expect((await send('GET', '/api/me', person.cookie)).statusCode).toBe(401);
  });

  it('sends a fresh cookie when an active session is extended', async () => {
    const person = await signUp('Active');
    expect((await send('GET', '/api/workspaces', person.cookie)).cookies).toEqual([]);
    // Pretend the 7-day session is 4 days old.
    await appPool.query(
      `UPDATE session SET expires_at = now() + interval '3 days' WHERE user_id = $1`,
      [person.id],
    );
    const response = await send('GET', '/api/workspaces', person.cookie);
    expect(response.cookies[0]?.name).toContain('session_token');
  });
});

describe('the login limit', () => {
  const logIn = (address: string, password: string) =>
    send('POST', '/api/auth/sign-in/email', '', { email: sara.email, password }, { address });

  it('stops the sixth try in a minute, even with the right password', async () => {
    const address = randomAddress();
    for (let attempt = 1; attempt <= 5; attempt++) {
      expect((await logIn(address, 'a wrong guess')).statusCode).toBe(401);
    }
    const blocked = await logIn(address, PASSWORD);
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json().message).toContain('Too many requests');
    expect(blocked.cookies).toEqual([]);

    // Someone at another address is not affected.
    expect((await logIn(randomAddress(), PASSWORD)).statusCode).toBe(200);
  });

  it('lets only five of twenty tries at the same moment through', async () => {
    const address = randomAddress();
    const tries = await Promise.all(Array.from({ length: 20 }, () => logIn(address, 'guess')));
    expect(tries.filter((response) => response.statusCode === 401)).toHaveLength(5);
    expect(tries.filter((response) => response.statusCode === 429)).toHaveLength(15);
  });

  it('counts in the database, so every live server sees the same number', async () => {
    const address = randomAddress();
    await logIn(address, 'a wrong guess');
    const { rows } = await appPool.query('SELECT key, count FROM rate_limit WHERE key LIKE $1', [
      `${address}|%`,
    ]);
    expect(rows).toEqual([{ key: `${address}|/sign-in/email`, count: 1 }]);
  });
});

describe('without a login', () => {
  it.each<[Method, string, object?]>([
    ['GET', '/api/me'],
    ['GET', '/api/workspaces'],
    ['POST', '/api/workspaces', { name: 'x' }],
    ['GET', `/api/workspaces/${randomUUID()}`],
    ['PATCH', `/api/workspaces/${randomUUID()}`, { name: 'x' }],
    ['DELETE', `/api/workspaces/${randomUUID()}`, { confirmName: 'x' }],
  ])('%s %s answers 401', async (method, url, body) => {
    expect((await send(method, url, '', body)).statusCode).toBe(401);
  });
});

describe('a request from another website', () => {
  it.each([['https://evil.example'], ['']])('is refused with origin "%s"', async (origin) => {
    const response = await send('POST', '/api/workspaces', sara.cookie, { name: 'x' }, {
      origin,
    });
    expect(response.statusCode).toBe(403);
  });
});

describe('creating a workspace', () => {
  it('makes you the owner, lists it, and records it', async () => {
    const person = await signUp('Creator');
    const workspace = await create(person, '  Café Acme  ');
    expect(workspace).toMatchObject({ name: 'Café Acme', slug: 'cafe-acme', role: 'owner' });

    expect((await send('GET', '/api/workspaces', person.cookie)).json()).toEqual([workspace]);
    expect((await send('GET', `/api/workspaces/${workspace.id}`, person.cookie)).json()).toEqual(
      workspace,
    );
    expect(await auditRows(workspace)).toEqual([
      {
        action: 'workspace.created',
        actor_user_id: person.id,
        before: null,
        after: { name: 'Café Acme', slug: 'cafe-acme' },
        request_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      },
    ]);
  });

  it('finds another address when the name is taken by a workspace you cannot see', async () => {
    const first = await create(sara, 'Taken name');
    const second = await create(lee, 'Taken name');
    expect(first.slug).toBe('taken-name');
    expect(second.slug).toMatch(/^taken-name-[0-9a-f]{6}$/);
  });

  it.each([
    [{ name: '   ' }, 'Enter a name.'],
    [{ name: 'x'.repeat(81) }, 'Use 80 characters or fewer.'],
  ])('refuses a bad name with a helpful message', async (body, message) => {
    const response = await send('POST', '/api/workspaces', sara.cookie, body);
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ message });
  });

  it.each([
    ['Acme', 'acme'],
    ['  R&D / Team 7! ', 'r-d-team-7'],
    ['東京', 'workspace'],
    ['a'.repeat(39) + ' bc', 'a'.repeat(39)],
  ])('turns the name %j into the address %s', (name, slug) => {
    expect(toSlug(name)).toBe(slug);
  });
});

describe('roles', () => {
  it.each<[Role, number, number]>([
    ['member', 403, 403],
    ['admin', 200, 403],
    ['owner', 200, 204],
  ])('%s: rename answers %i, delete answers %i', async (role, rename, remove) => {
    const workspace = await create(sara, `Roles ${role}`);
    const person = await signUp(role);
    await addMember(workspace, sara, person, role);
    const url = `/api/workspaces/${workspace.id}`;

    expect((await send('GET', url, person.cookie)).json().role).toBe(role);
    expect((await send('PATCH', url, person.cookie, { name: 'New' })).statusCode).toBe(rename);
    const { name } = (await send('GET', url, person.cookie)).json();
    expect(name).toBe(rename === 200 ? 'New' : `Roles ${role}`);
    expect((await send('DELETE', url, person.cookie, { confirmName: name })).statusCode).toBe(remove);

    // A refused change must not leave an audit row that says it happened.
    const actions = (await auditRows(workspace)).map((row) => row.action);
    expect(actions).toEqual([
      'workspace.created',
      ...(rename === 200 ? ['workspace.renamed'] : []),
      ...(remove === 204 ? ['workspace.deleted'] : []),
    ]);
  });
});

describe('a workspace you are not in', () => {
  it.each<[Method, object?]>([
    ['GET'],
    ['PATCH', { name: 'Hacked' }],
    ['DELETE', { confirmName: 'Private' }],
  ])('%s answers exactly like a workspace that does not exist', async (method, body) => {
    const workspace = await create(sara, 'Private');
    const hidden = await send(method, `/api/workspaces/${workspace.id}`, lee.cookie, body);
    const missing = await send(method, `/api/workspaces/${randomUUID()}`, lee.cookie, body);
    const nonsense = await send(method, '/api/workspaces/not-an-id', lee.cookie, body);

    expect(hidden.statusCode).toBe(404);
    expect(hidden.json()).toEqual({ message: 'Workspace not found.' });
    expect(missing.json()).toEqual(hidden.json());
    expect(nonsense.json()).toEqual(hidden.json());
    expect(await auditRows(workspace)).toHaveLength(1);
  });

  it('is not in your list', async () => {
    const workspace = await create(sara, 'Not for Lee');
    const list: Workspace[] = (await send('GET', '/api/workspaces', lee.cookie)).json();
    expect(list.map((item) => item.id)).not.toContain(workspace.id);
  });
});

describe('renaming and deleting', () => {
  it('records the name before and after', async () => {
    const workspace = await create(sara, 'Before');
    await send('PATCH', `/api/workspaces/${workspace.id}`, sara.cookie, { name: 'After' });
    expect((await auditRows(workspace)).at(-1)).toMatchObject({
      action: 'workspace.renamed',
      before: { name: 'Before' },
      after: { name: 'After' },
    });
  });

  it('refuses to delete when the typed name is wrong', async () => {
    const workspace = await create(sara, 'Careful');
    const url = `/api/workspaces/${workspace.id}`;
    const response = await send('DELETE', url, sara.cookie, { confirmName: 'careful' });
    expect(response.statusCode).toBe(400);
    expect((await send('GET', url, sara.cookie)).statusCode).toBe(200);
  });

  it('hides a deleted workspace but keeps its history', async () => {
    const workspace = await create(sara, 'Goodbye');
    const url = `/api/workspaces/${workspace.id}`;
    const body = { confirmName: 'Goodbye' };
    expect((await send('DELETE', url, sara.cookie, body)).statusCode).toBe(204);

    expect((await send('GET', url, sara.cookie)).statusCode).toBe(404);
    expect((await send('PATCH', url, sara.cookie, { name: 'Back' })).statusCode).toBe(404);
    const list: Workspace[] = (await send('GET', '/api/workspaces', sara.cookie)).json();
    expect(list.map((item) => item.id)).not.toContain(workspace.id);
    const actions = (await auditRows(workspace)).map((row) => row.action);
    expect(actions).toEqual(['workspace.created', 'workspace.deleted']);
  });

  it('waits for someone who is already deleting it, then answers 404', async () => {
    const workspace = await create(sara, 'Twice');
    // The first delete, paused before it is saved.
    const first = await appPool.connect();
    await first.query('BEGIN');
    await first.query(`SELECT set_config('app.workspace_id', $1, true)`, [workspace.id]);
    await first.query('UPDATE workspaces SET deleted_at = now()');

    const second = send('DELETE', `/api/workspaces/${workspace.id}`, sara.cookie, {
      confirmName: 'Twice',
    });
    await vi.waitFor(async () => {
      const { rows } = await appPool.query('SELECT FROM pg_locks WHERE NOT granted');
      expect(rows.length).toBeGreaterThan(0);
    });
    await first.query('COMMIT');
    first.release();

    expect((await second).statusCode).toBe(404);
    expect((await auditRows(workspace)).map((row) => row.action)).toEqual(['workspace.created']);
  });
});
