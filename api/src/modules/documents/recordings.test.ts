import { MOST_RECORDING_BYTES, type Project, type Workspace } from '@driftline/shared';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { closeAll, create, createProject, send, sendRaw, signUp, type Person } from '../../test/http.js';
import { rawSql } from '../../test/raw-sql.js';

const fetch = vi.spyOn(globalThis, 'fetch');
const recording = Buffer.from('not really a recording');

let sara: Person;
let workspace: Workspace;
let project: Project;

beforeAll(async () => {
  sara = await signUp('Sara');
});
beforeEach(async () => {
  workspace = await create(sara, 'Work');
  ({ project } = await createProject(workspace, sara));
  await switchAi(true);
  fetch.mockClear();
  fetch.mockImplementation(async () => Response.json({ text: ' We start on Monday. ' }));
});
afterAll(closeAll);

const switchAi = (isEnabled: boolean) =>
  send('PUT', `/api/workspaces/${workspace.id}/ai`, sara.cookie, { isEnabled });

function upload(body = recording, type = 'audio/mpeg') {
  const url = `/api/workspaces/${workspace.id}/projects/${project.id}/transcripts`;
  const headers = { cookie: sara.cookie, origin: 'http://localhost:5173', 'content-type': type };
  return sendRaw('POST', url, headers, body);
}
async function callsToday() {
  const { rows } = await rawSql({ workspaceId: workspace.id }, 'SELECT calls FROM ai_usage');
  return rows[0]?.calls ?? 0;
}

it('gives the text back, and saves nothing', async () => {
  const response = await upload(recording, 'audio/webm;codecs=opus');
  expect([response.statusCode, response.json()]).toEqual([200, { text: 'We start on Monday.' }]);
  const [address, options] = fetch.mock.calls[0]!;
  expect(address).toBe('http://ai.invalid/audio/transcriptions');
  const form = options!.body as FormData;
  const file = form.get('file') as File;
  expect(file.name).toBe('recording.webm');
  expect(Buffer.from(await file.arrayBuffer())).toEqual(recording);
  expect(form.get('model')).toBe('whisper-large-v3-turbo');
  expect(await callsToday()).toBe(1);
  const documents = await rawSql({ workspaceId: workspace.id }, 'SELECT id FROM documents');
  expect(documents.rows).toEqual([]);
});

it('refuses other files, without a question to the AI', async () => {
  expect((await upload(recording, 'video/x-unknown')).statusCode).toBe(415);
  expect((await upload(recording, 'image/png')).statusCode).toBe(415);
  expect((await upload(Buffer.alloc(0))).statusCode).toBe(415);
  expect((await upload(Buffer.alloc(MOST_RECORDING_BYTES + 1))).statusCode).toBe(413);
  expect(fetch).not.toHaveBeenCalled();
  expect(await callsToday()).toBe(0);
});

it('needs the AI to be on', async () => {
  await switchAi(false);
  expect((await upload()).statusCode).toBe(409);
  expect(fetch).not.toHaveBeenCalled();
});

it('says so when it is silent, or when the AI is down, which does not count', async () => {
  fetch.mockImplementationOnce(async () => Response.json({ text: '  ' }));
  expect((await upload()).statusCode).toBe(422);
  expect(await callsToday()).toBe(1);
  fetch.mockImplementationOnce(async () => new Response('{}', { status: 429 }));
  expect((await upload()).statusCode).toBe(503);
  expect(await callsToday()).toBe(1);
});
