import type { GithubConnection, Project, Suggestion, Task, Workspace } from '@driftline/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { callHook, pullRequestEvent } from '../../test/github.js';
import {
  addMember,
  closeAll,
  create,
  createProject,
  routes,
  send,
  sendRaw,
  signUp,
  type Person,
} from '../../test/http.js';
import * as doors from '../../db/withWorkspace.js';
import { rawSql } from '../../test/raw-sql.js';

let sara: Person;
let lee: Person;
let tom: Person;
let workspace: Workspace;
let project: Project;
let task: Task;
let addTask: (title: string) => Promise<Task>;
let hook: GithubConnection;

beforeAll(async () => {
  [sara, lee, tom] = await Promise.all([signUp('Sara'), signUp('Lee'), signUp('Tom')]);
});
beforeEach(async () => {
  workspace = await create(sara, 'Work');
  await addMember(workspace, sara, lee, 'member');
  await addMember(workspace, sara, tom, 'admin');
  ({ project, addTask } = await createProject(workspace, sara));
  task = await addTask('Login');
  expect((await send('POST', settings(), tom.cookie)).statusCode).toBe(204);
  hook = await readHook();
});
afterAll(closeAll);

const inWorkspace = (path: string) => `/api/workspaces/${workspace.id}${path}`;
const settings = () => inWorkspace(`/projects/${project.id}/github`);
const readHook = async () => (await send('GET', settings(), sara.cookie)).json().connection;

const merged = { state: 'closed', merged_at: '2027-01-07T10:00:00Z', updated_at: '2027-01-07T10:00:00Z' };

async function tell(changes: object = {}) {
  const response = await callHook(hook, 'pull_request', pullRequestEvent(changes));
  expect(response.statusCode).toBe(204);
}
async function linkedTo(id = task.id) {
  return (await send('GET', inWorkspace(`/tasks/${id}/pull-requests`), lee.cookie)).json();
}
async function pending(): Promise<Suggestion[]> {
  return (await send('GET', inWorkspace('/suggestions'), lee.cookie)).json().pending;
}
async function history(): Promise<{ action: string; actorName: string }[]> {
  return (await send('GET', inWorkspace('/audit'), sara.cookie)).json().entries;
}

describe('the connection', () => {
  it('shows the address and the secret to a manager, and to nobody else', async () => {
    expect(hook).toEqual({
      address: expect.stringMatching(/^http:\/\/localhost:5173\/api\/hooks\/github\/[0-9a-f-]{36}$/),
      secret: expect.stringMatching(/^[0-9a-f]{64}$/),
      repository: null,
      connectedBy: 'Tom',
      isWorking: true,
    });
    for (const method of ['GET', 'POST', 'DELETE'] as const) {
      expect((await send(method, settings(), lee.cookie)).statusCode).toBe(403);
    }
    // The secret is not in the database.
    const { rows } = await rawSql({ workspaceId: workspace.id }, 'SELECT * FROM github_connections');
    expect(JSON.stringify(rows)).not.toContain(hook.secret);
  });

  it('is confirmed by the first call, once', async () => {
    const ping = { zen: 'Design for failure.', repository: { full_name: 'acme/shop' } };
    expect((await callHook(hook, 'ping', ping)).statusCode).toBe(204);
    expect((await callHook(hook, 'ping', ping)).statusCode).toBe(204);
    expect(await readHook()).toMatchObject({ repository: 'acme/shop' });
    const actions = (await history()).map((entry) => entry.action);
    expect(actions.filter((action) => action === 'github.confirmed')).toHaveLength(1);
  });

  it('exists once for a project, and stops when it is removed', async () => {
    expect((await send('POST', settings(), sara.cookie)).statusCode).toBe(409);
    expect((await send('DELETE', settings(), sara.cookie)).statusCode).toBe(204);
    expect((await send('GET', settings(), sara.cookie)).json()).toEqual({ connection: null });
    expect((await send('DELETE', settings(), sara.cookie)).statusCode).toBe(404);
    expect((await callHook(hook, 'pull_request', pullRequestEvent())).statusCode).toBe(404);
    expect(await linkedTo()).toEqual([]);

    // A new one has a new address and a new secret.
    await send('POST', settings(), sara.cookie);
    const next = await readHook();
    expect(next.address).not.toBe(hook.address);
    expect(next.secret).not.toBe(hook.secret);
  });

  it('stops when the person who made it leaves', async () => {
    await send('DELETE', inWorkspace(`/members/${tom.id}`), sara.cookie);
    expect(await readHook()).toMatchObject({ connectedBy: 'Tom', isWorking: false });
    expect((await callHook(hook, 'pull_request', pullRequestEvent())).statusCode).toBe(404);
    expect(await linkedTo()).toEqual([]);
  });
});

describe('who may call', () => {
  it('refuses everything without the right signature, before it asks the database', async () => {
    const find = vi.spyOn(doors, 'findConnection');
    const path = new URL(hook.address).pathname;
    const body = JSON.stringify(pullRequestEvent());
    const headers = { 'content-type': 'application/json', 'x-github-event': 'pull_request' };
    const wrong = `sha256=${'0'.repeat(64)}`;
    for (const signature of [undefined, '', 'sha256=', wrong, hook.secret]) {
      const signed = { ...headers, ...(signature !== undefined && { 'x-hub-signature-256': signature }) };
      expect((await sendRaw('POST', path, signed, body)).statusCode).toBe(401);
    }
    const stolen = { address: hook.address, secret: 'guessed' };
    expect((await callHook(stolen, 'pull_request', pullRequestEvent())).statusCode).toBe(401);
    expect(find).not.toHaveBeenCalled();
    find.mockRestore();
    expect(await linkedTo()).toEqual([]);
  });

  it('refuses the signature of another connection', async () => {
    const other = await createProject(workspace, sara, 'Other');
    const url = inWorkspace(`/projects/${other.project.id}/github`);
    await send('POST', url, sara.cookie);
    const { secret } = (await send('GET', url, sara.cookie)).json().connection;
    const mixed = { address: hook.address, secret };
    expect((await callHook(mixed, 'pull_request', pullRequestEvent())).statusCode).toBe(401);
  });

  it('is one of the few addresses that accept changes from anywhere', async () => {
    const changes = routes.filter((name) => !/^(GET|HEAD) /.test(name));
    expect(changes.length).toBeGreaterThan(30);
    const open: string[] = [];
    for (const name of changes) {
      const [method, url] = name.split(' ') as ['POST', string];
      const response = await sendRaw(method, url, { origin: 'https://evil.example' });
      const isRefused = response.statusCode === 403 && response.json().message.includes('did not come');
      if (!isRefused) open.push(name);
    }
    // Connected apps call these from their own servers. They use a token, never a cookie.
    expect(open).toEqual([
      'POST /api/auth/oauth2/register',
      'POST /api/auth/oauth2/token',
      'POST /api/auth/oauth2/revoke',
      'POST /api/mcp',
      'DELETE /api/mcp',
      'POST /api/hooks/github/:connectionId',
    ]);
  });

  it('says 400 for something signed that is not what GitHub sends', async () => {
    expect((await callHook(hook, 'pull_request', { hello: true })).statusCode).toBe(400);
    expect((await callHook(hook, 'push', { hello: true })).statusCode).toBe(204);
  });
});

describe('pull requests', () => {
  it('are shown at the tasks that they mention', async () => {
    await tell();
    expect(await linkedTo()).toEqual([
      {
        repository: 'acme/shop',
        number: 5,
        title: 'Fix the login (T-1)',
        url: 'https://github.com/acme/shop/pull/5',
        state: 'open',
        author: 'octocat',
      },
    ]);
    // It happened in the name of the person who connected the project.
    expect((await history())[0]).toMatchObject({
      action: 'pull_request.changed',
      actorName: 'Tom',
      taskTitle: 'Login',
      after: { repository: 'acme/shop', number: 5, state: 'open' },
    });
  });

  it('can arrive as a form, which is what GitHub chooses by itself', async () => {
    const response = await callHook(hook, 'pull_request', pullRequestEvent(), { asForm: true });
    expect(response.statusCode).toBe(204);
    expect(await linkedTo()).toHaveLength(1);
  });

  it('save nothing when they mention no task of this project', async () => {
    const other = await createProject(workspace, sara, 'Other');
    await other.addTask('One');
    const second = await other.addTask('Two');
    await tell({ title: 'No task' });
    await tell({ title: 'T-2 and T-99' }); // T-2 exists only in the other project
    expect(await linkedTo()).toEqual([]);
    expect(await linkedTo(second.id)).toEqual([]);
  });

  it('lose the link when the task is not mentioned any more', async () => {
    const second = await addTask('Logout');
    await tell({ title: 'T-1 and T-2' });
    await tell({ title: 'Only T-2', updated_at: '2027-01-06T11:00:00Z' });
    expect(await linkedTo()).toEqual([]);
    expect(await linkedTo(second.id)).toMatchObject([{ title: 'Only T-2' }]);
    expect((await history()).map((entry) => entry.action)).toContain('pull_request.unlinked');
  });

  it('ignore old news, and the same news twice', async () => {
    await tell(merged);
    const before = await history();
    await tell(merged);
    await tell({ updated_at: '2027-01-06T10:00:00Z' }); // "opened" arrives too late
    expect(await linkedTo()).toMatchObject([{ state: 'merged' }]);
    expect(await history()).toEqual(before);
  });

  it('are saved once when the same news arrives twice at the same moment', async () => {
    await Promise.all([tell(merged), tell(merged), tell(merged)]);
    expect(await linkedTo()).toHaveLength(1);
    expect(await pending()).toHaveLength(1);
  });
});

describe('a merged pull request', () => {
  it('asks whether the task is done, and a yes moves it', async () => {
    await tell();
    expect(await pending()).toEqual([]);
    await tell(merged);
    const [suggestion] = await pending();
    expect(suggestion).toMatchObject({
      kind: 'done',
      source: 'Fix the login (T-1)',
      authorName: 'Tom',
      task: { id: task.id, status: 'todo' },
      pullRequest: { repository: 'acme/shop', number: 5, url: 'https://github.com/acme/shop/pull/5' },
    });
    const approve = inWorkspace(`/suggestions/${suggestion!.id}/approve`);
    expect((await send('POST', approve, lee.cookie, { kind: 'delay' })).statusCode).toBe(400);
    expect((await send('POST', approve, lee.cookie, { kind: 'done' })).statusCode).toBe(204);
    const tasks = await send('GET', inWorkspace(`/projects/${project.id}/tasks`), lee.cookie);
    expect(tasks.json()).toMatchObject([{ status: 'done' }]);
    const [first, second] = await history();
    expect([first!.action, second!.action].sort()).toEqual(['suggestion.approved', 'task.moved']);
    expect(first!.actorName).toBe('Lee');
    expect((await send('POST', approve, lee.cookie, { kind: 'done' })).statusCode).toBe(409);
  });

  it('asks nothing while another one is open, or when the task is done', async () => {
    await tell({ number: 6 });
    await tell(merged);
    expect(await pending()).toEqual([]);
    await tell({ ...merged, number: 6 });
    expect(await pending()).toHaveLength(1);

    const second = await addTask('Logout');
    await send('POST', inWorkspace(`/tasks/${second.id}/move`), lee.cookie, { status: 'done', afterId: null });
    await tell({ ...merged, number: 7, title: 'T-2' });
    expect(await pending()).toHaveLength(1);
  });

  it('does not ask again after you said no', async () => {
    await tell(merged);
    const [suggestion] = await pending();
    await send('POST', inWorkspace(`/suggestions/${suggestion!.id}/refuse`), lee.cookie);
    await tell({ ...merged, title: 'T-1 with a better title', updated_at: '2027-01-08T10:00:00Z' });
    expect(await linkedTo()).toMatchObject([{ title: 'T-1 with a better title' }]);
    expect(await pending()).toEqual([]);
  });
});
