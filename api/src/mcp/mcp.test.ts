import { createHash, randomBytes } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import {
  addMember,
  closeAll,
  create,
  createProject,
  send,
  sendRaw,
  signUp,
  type Person,
} from '../test/http.js';
import { rawSql } from '../test/raw-sql.js';

// Plays the part of Claude: registers, sends a person to log in, gets a token, uses tools.

const ORIGIN = 'http://localhost:5173';
const CALLBACK = 'https://claude.ai/api/mcp/auth_callback';
const FORM = { 'content-type': 'application/x-www-form-urlencoded' };

afterAll(closeAll);

const address = () => ({ 'x-forwarded-for': `10.9.${randomBytes(1)[0]}.${randomBytes(1)[0]}` });

async function register(name = 'Claude'): Promise<string> {
  const response = await sendRaw(
    'POST',
    '/api/auth/oauth2/register',
    { 'content-type': 'application/json', ...address() },
    JSON.stringify({
      client_name: name,
      redirect_uris: [CALLBACK],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
      scope: 'driftline offline_access',
    }),
  );
  expect(response.statusCode, response.body).toBeLessThan(300);
  return response.json().client_id;
}

const getToken = (fields: Record<string, string>) =>
  sendRaw(
    'POST',
    '/api/auth/oauth2/token',
    { ...FORM, ...address() },
    new URLSearchParams(fields).toString(),
  );

async function connect(person: Person, clientId?: string) {
  const client = clientId ?? (await register());
  const verifier = randomBytes(32).toString('base64url');
  const query = new URLSearchParams({
    response_type: 'code',
    client_id: client,
    redirect_uri: CALLBACK,
    scope: 'driftline offline_access',
    state: 'state',
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
    resource: `${ORIGIN}/api/mcp`,
  });
  const asked = await send('GET', `/api/auth/oauth2/authorize?${query}`, person.cookie);
  expect(asked.statusCode, asked.body).toBe(302);
  let next = new URL(asked.headers.location!, ORIGIN);
  if (next.pathname === '/connect') {
    const allowed = await send('POST', '/api/auth/oauth2/consent', person.cookie, {
      accept: true,
      oauth_query: next.search.slice(1),
    });
    expect(allowed.statusCode, allowed.body).toBe(200);
    next = new URL(allowed.json().url);
  }
  const response = await getToken({
    grant_type: 'authorization_code',
    client_id: client,
    code: next.searchParams.get('code')!,
    redirect_uri: CALLBACK,
    code_verifier: verifier,
    resource: `${ORIGIN}/api/mcp`,
  });
  expect(response.statusCode, response.body).toBe(200);
  const { access_token: token, refresh_token: refreshToken } = response.json();
  return { client, token, refreshToken };
}

const ask = (token: string, method: string, params: object = {}) =>
  sendRaw(
    'POST',
    '/api/mcp',
    {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...(token && { authorization: `Bearer ${token}` }),
    },
    JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  );

async function use(token: string, name: string, input: object = {}) {
  const response = await ask(token, 'tools/call', { name, arguments: input });
  expect(response.statusCode, response.body).toBe(200);
  // An answer is plain JSON, or one event that has the JSON.
  const text = /^data: (.*)$/m.exec(response.body)?.[1] ?? response.body;
  const { result } = JSON.parse(text);
  const answer = result.content[0].text;
  return result.isError ? { error: answer } : JSON.parse(answer);
}

const listConnections = async (person: Person) =>
  (await send('GET', '/api/connections', person.cookie)).json().connections;

describe('connecting an app', () => {
  it('tells an app without a token where to log in', async () => {
    const refused = await ask('', 'tools/list');
    expect(refused.statusCode).toBe(401);
    expect(refused.headers['www-authenticate']).toContain(
      `resource_metadata="${ORIGIN}/.well-known/oauth-protected-resource/api/mcp"`,
    );
    const resource = await send('GET', '/.well-known/oauth-protected-resource/api/mcp');
    expect(resource.json()).toMatchObject({
      resource: `${ORIGIN}/api/mcp`,
      authorization_servers: [`${ORIGIN}/api/auth`],
    });
    const login = await send('GET', '/.well-known/oauth-authorization-server/api/auth');
    expect(login.json()).toMatchObject({
      issuer: `${ORIGIN}/api/auth`,
      registration_endpoint: `${ORIGIN}/api/auth/oauth2/register`,
      code_challenge_methods_supported: ['S256'],
      scopes_supported: ['driftline', 'offline_access'],
    });
  });

  it('refuses a made-up token', async () => {
    expect((await ask('made-up', 'tools/list')).statusCode).toBe(401);
  });

  it('lets a person connect several apps, and disconnect one of them', async () => {
    const sara = await signUp('Sara');
    const first = await connect(sara);
    const second = await connect(sara);
    // Two Claude accounts that share one registration are still two connections.
    const third = await connect(sara, second.client);
    const connections = await listConnections(sara);
    expect(connections).toHaveLength(3);
    expect(connections[0]).toMatchObject({ appName: 'Claude' });

    const url = `/api/connections/${connections[0].id}`;
    const stranger = await signUp('Lee');
    expect((await send('DELETE', url, stranger.cookie)).statusCode).toBe(404);
    expect((await send('DELETE', url, sara.cookie)).statusCode).toBe(204);

    // Exactly one of the three stops, at once, and cannot get a new token either.
    const apps = [first, second, third];
    const answers = await Promise.all(apps.map(({ token }) => ask(token, 'tools/list')));
    const codes = answers.map(({ statusCode }) => statusCode).sort();
    expect(codes).toEqual([200, 200, 401]);
    const gone = apps[answers.findIndex(({ statusCode }) => statusCode === 401)]!;
    const renewed = await getToken({
      grant_type: 'refresh_token',
      client_id: gone.client,
      refresh_token: gone.refreshToken,
    });
    expect(renewed.statusCode).toBe(400);
    expect(await listConnections(sara)).toHaveLength(2);
  });

  it('goes on after the person logs out or the login in the browser ends', async () => {
    const sara = await signUp('Sara');
    const app = await connect(sara);
    await rawSql({}, `UPDATE session SET expires_at = now() - interval '1 day' WHERE user_id = $1`, [
      sara.id,
    ]);
    const renewed = await getToken({
      grant_type: 'refresh_token',
      client_id: app.client,
      refresh_token: app.refreshToken,
    });
    expect(renewed.statusCode, renewed.body).toBe(200);
    expect((await ask(renewed.json().access_token, 'tools/list')).statusCode).toBe(200);
  });

  it('refuses a token that has expired', async () => {
    const sara = await signUp('Sara');
    const { token } = await connect(sara);
    await rawSql(
      {},
      `UPDATE oauth_access_token SET expires_at = now() - interval '1 day' WHERE user_id = $1`,
      [sara.id],
    );
    expect((await ask(token, 'tools/list')).statusCode).toBe(401);
  });

  it('does not let people change the registration of an app', async () => {
    const sara = await signUp('Sara');
    const client = await register();
    const response = await send('POST', '/api/auth/oauth2/update-client', sara.cookie, {
      client_id: client,
      update: { client_name: 'Mine' },
    });
    expect(response.statusCode).toBeGreaterThanOrEqual(400);
  });
});

describe('the tools', () => {
  it('show only what the person may see, with the role of this moment', async () => {
    const [owner, member, stranger] = [await signUp('Olga'), await signUp('Max'), await signUp('Lee')];
    const workspace = await create(owner, 'Acme');
    await addMember(workspace, owner, member, 'member');
    const { project, addTask } = await createProject(workspace, owner);
    await addTask('Login page');
    const place = { workspace: workspace.slug, project: project.slug };
    const { token: ofOwner } = await connect(owner);
    const { token: ofMember } = await connect(member);
    const { token: ofStranger } = await connect(stranger);

    expect(await use(ofMember, 'list_workspaces')).toEqual([
      { workspace: workspace.slug, name: 'Acme', yourRole: 'member' },
    ]);
    expect((await use(ofMember, 'read_project', place)).tasks).toMatchObject([
      { number: 1, title: 'Login page' },
    ]);
    expect(await use(ofStranger, 'list_workspaces')).toEqual([]);
    expect(await use(ofStranger, 'read_project', place)).toMatchObject({
      error: expect.stringContaining('Workspace not found'),
    });

    // The history is only for owners and admins.
    const history = { workspace: workspace.slug };
    expect((await use(ofOwner, 'read_history', history)).changes.length).toBeGreaterThan(0);
    expect(await use(ofMember, 'read_history', history)).toEqual({
      error: 'Your role does not allow this.',
    });
    const members = `/api/workspaces/${workspace.id}/members/${member.id}`;
    const role = { role: 'admin', customRoleId: null };
    const changed = await send('PATCH', members, owner.cookie, role);
    expect(changed.statusCode, changed.body).toBeLessThan(300);
    expect((await use(ofMember, 'read_history', history)).changes.length).toBeGreaterThan(0);

    expect((await send('DELETE', members, owner.cookie)).statusCode).toBe(204);
    expect(await use(ofMember, 'list_workspaces')).toEqual([]);
    expect(await use(ofMember, 'read_project', place)).toHaveProperty('error');
  });

  it('answer for tasks, documents, weeks and the search', async () => {
    const owner = await signUp('Olga');
    const workspace = await create(owner, 'Acme');
    const { project, addTask } = await createProject(workspace, owner);
    await addTask('Login page');
    const made = await send(
      'POST',
      `/api/workspaces/${workspace.id}/projects/${project.id}/documents`,
      owner.cookie,
      { kind: 'doc', title: 'Rules', body: 'Only blue buttons.' },
    );
    const { token } = await connect(owner);
    const place = { workspace: workspace.slug, project: project.slug };

    expect((await use(token, 'list_projects', place)).projects).toMatchObject([
      { project: project.slug, tasksInTotal: 1 },
    ]);
    expect(await use(token, 'read_task', { ...place, number: 1 })).toMatchObject({
      title: 'Login page',
      comments: [],
    });
    expect(await use(token, 'list_documents', place)).toMatchObject([{ title: 'Rules' }]);
    expect(
      await use(token, 'read_document', { ...place, documentId: made.json().id }),
    ).toMatchObject({ body: 'Only blue buttons.' });
    expect(await use(token, 'read_week', place)).toMatchObject({
      projects: [{ project: project.slug, addedCount: 1 }],
    });
    expect(Array.isArray(await use(token, 'search', { ...place, query: 'login' }))).toBe(true);
  });

  it('turn a delay into a card, and change the task only after a person approves', async () => {
    const owner = await signUp('Olga');
    const workspace = await create(owner, 'Acme');
    const { project, addTask } = await createProject(workspace, owner);
    const task = await addTask('Login page');
    const { token } = await connect(owner);
    const report = {
      workspace: workspace.slug,
      project: project.slug,
      number: 1,
      expectedOn: '2090-01-06',
      reason: 'The designer is ill.',
    };
    expect(await use(token, 'suggest_delay', report)).toHaveProperty('saved');
    expect(await use(token, 'suggest_delay', report)).toHaveProperty('error');
    expect(await use(token, 'suggest_delay', { ...report, expectedOn: '2020-01-06' })).toEqual({
      error: 'This day is in the past.',
    });

    const url = `/api/workspaces/${workspace.id}`;
    const expected = async () =>
      (await send('GET', `${url}/projects/${project.id}/tasks`, owner.cookie)).json()[0].expectedOn;
    expect(await expected()).toBeNull();

    const { pending } = (await send('GET', `${url}/suggestions`, owner.cookie)).json();
    expect(pending).toMatchObject([
      { kind: 'delay', app: 'Claude', authorName: 'Olga', source: 'The designer is ill.' },
    ]);
    const approved = await send('POST', `${url}/suggestions/${pending[0].id}/approve`, owner.cookie, {
      kind: 'delay',
      expectedOn: '2090-01-06',
      seen: { dueOn: task.dueOn, expectedOn: task.expectedOn },
    });
    expect(approved.statusCode, approved.body).toBeLessThan(300);
    expect(await expected()).toBe('2090-01-06');
  });
});
