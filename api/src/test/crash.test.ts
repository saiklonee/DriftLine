import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { LiveMessage, SuggestionList, Workspace } from '@driftline/shared';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { closeAll, create, createProject, send, signUp, type Person } from './http.js';
import { rawSql } from './raw-sql.js';
import { startApi } from './start-api.js';

// Kills the real server in the middle of its work, and checks that nothing is lost and
// nothing happens twice. `send` talks to a second server, which goes on running.

/** Free on GitHub and in development, where 3000, 4010 and 5173 are used. */
const PORT = 3199;
const ORIGIN = 'http://localhost:5173';

let sara: Person;
let api: Awaited<ReturnType<typeof startApi>>;

/** Plays the AI. It takes a question, and answers only when it is allowed to. */
let mayAnswer = false;
let questionCount = 0;
const ai = createServer((request, response) => {
  request.resume();
  questionCount += 1;
  if (!mayAnswer) return; // The server is killed while it waits for this answer.
  const found = [
    {
      message: 1,
      quote: 'Auth will be 3 days late',
      task: 1,
      kind: 'delay',
      certainty: 'sure',
      days_late: 3,
      more_days: null,
      until: null,
      waits_for: null,
    },
  ];
  const content = JSON.stringify({ found });
  response.setHeader('content-type', 'application/json');
  response.end(JSON.stringify({ choices: [{ message: { content } }] }));
});

async function restart() {
  const aiPort = (ai.address() as AddressInfo).port;
  api = await startApi(PORT, {
    AI_API_URL: `http://127.0.0.1:${aiPort}`,
    // A message counts as forgotten after six times as long.
    AI_QUIET_MS: '50',
  });
}

beforeAll(async () => {
  ai.listen(0, '127.0.0.1');
  sara = await signUp('Sara');
  await restart();
}, 30_000);
afterAll(async () => {
  await api.crash();
  ai.closeAllConnections();
  ai.close();
  await closeAll();
});

/** A request to the server that gets killed. */
const post = (path: string, body?: object) =>
  fetch(api.address + path, {
    method: 'POST',
    headers: {
      cookie: sara.cookie,
      origin: ORIGIN,
      ...(body && { 'content-type': 'application/json' }),
    },
    body: body && JSON.stringify(body),
  });

it('reads a message again when it crashed while the AI was thinking, and saves one card', async () => {
  const workspace = await create(sara, 'Crash');
  const base = `/api/workspaces/${workspace.id}`;
  const { project, addTask } = await createProject(workspace, sara);
  const { id: taskId } = await addTask('Auth');
  await send('PATCH', `${base}/tasks/${taskId}`, sara.cookie, { dueOn: '2030-01-09' });
  await send('PUT', `${base}/ai`, sara.cookie, { isEnabled: true });
  const list = async (): Promise<SuggestionList> =>
    (await send('GET', `${base}/suggestions`, sara.cookie)).json();

  const message = { id: randomUUID(), body: 'Auth will be 3 days late' };
  const inProject = `${base}/projects/${project.id}`;
  expect((await post(`${inProject}/messages`, message)).status).toBe(204);
  await vi.waitFor(() => expect(questionCount).toBe(1), { timeout: 5000 });
  await api.crash();
  expect((await list()).pending).toEqual([]);

  await restart();
  mayAnswer = true;
  // Opening the project is enough.
  await vi.waitFor(
    async () => {
      expect((await post(`${inProject}/read-chat`)).ok).toBe(true);
      expect((await list()).pending).toMatchObject([{ messageId: message.id, status: 'pending' }]);
    },
    { timeout: 10_000, interval: 200 },
  );
  // Sending it again, because the browser never got an answer, changes nothing either.
  expect((await post(`${inProject}/messages`, message)).status).toBe(204);
  await post(`${inProject}/read-chat`);
  const saved = await rawSql(
    { userId: sara.id, workspaceId: workspace.id },
    `SELECT (SELECT count(*)::int FROM suggestions) AS suggestions,
            (SELECT count(*)::int FROM messages) AS messages,
            (SELECT count(*)::int FROM audit_log WHERE action = 'suggestion.created') AS created`,
  );
  expect(saved.rows).toEqual([{ suggestions: 1, messages: 1, created: 1 }]);
}, 40_000);

it('tells a browser everything it missed while the server was down, and nothing twice', async () => {
  const workspace: Workspace = await create(sara, 'Dropped');
  const { project } = await createProject(workspace, sara); // change 2
  const path = `/api/workspaces/${workspace.id}`;
  const rename = async (name: string) => {
    const response = await send('PATCH', `${path}/projects/${project.id}`, sara.cookie, { name });
    expect(response.statusCode).toBe(204);
  };

  const heard: number[] = [];
  let isClosed = false;
  /** Does what the browser does: it asks for what came after the last thing it heard. */
  function connect(after: number) {
    const socket = new WebSocket(`${api.address.replace('http', 'ws')}${path}/live?after=${after}`, {
      headers: { cookie: sara.cookie, origin: ORIGIN },
    });
    socket.on('message', (data) => {
      const news: LiveMessage = JSON.parse(String(data));
      if (news.type !== 'changes') return;
      // While connecting, the server may send a change twice, and the browser ignores it.
      const lastSeen = heard.at(-1) ?? after;
      heard.push(...news.changes.map(({ seq }) => seq).filter((seq) => seq > lastSeen));
    });
    socket.on('error', () => {});
    socket.on('close', () => (isClosed = true));
    return socket;
  }

  connect(2);
  await rename('Before the crash'); // change 3
  await vi.waitFor(() => expect(heard).toEqual([3]), { timeout: 5000 });

  await api.crash();
  await vi.waitFor(() => expect(isClosed).toBe(true));
  await rename('While it was down'); // change 4
  await rename('Still down'); // change 5

  await restart();
  const again = connect(heard.at(-1)!);
  await vi.waitFor(() => expect(heard).toEqual([3, 4, 5]), { timeout: 5000 });
  await rename('And it goes on'); // change 6
  await vi.waitFor(() => expect(heard).toEqual([3, 4, 5, 6]), { timeout: 5000 });
  again.terminate();
}, 40_000);
