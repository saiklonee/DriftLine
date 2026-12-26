import { addDays, addWorkdays, type Project, type Task, type Workspace } from '@driftline/shared';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import {
  addMember,
  closeAll,
  create,
  createProject,
  send,
  sendRaw,
  signUp,
  type Person,
} from '../../test/http.js';
import { rawSql } from '../../test/raw-sql.js';

let sara: Person;
let lee: Person;
let workspace: Workspace;
let project: Project;
let addTask: (title: string) => Promise<Task>;

beforeAll(async () => {
  [sara, lee] = await Promise.all([signUp('Sara'), signUp('Lee')]);
});
beforeEach(async () => {
  workspace = await create(sara, 'Work');
  await addMember(workspace, sara, lee, 'member');
  ({ project, addTask } = await createProject(workspace, sara));
});
afterAll(closeAll);

const inWorkspace = (path: string) => `/api/workspaces/${workspace.id}${path}`;
const setting = async (person: Person) =>
  (await send('GET', inWorkspace('/calendar'), person.cookie)).json();

async function makeLink(person: Person): Promise<string> {
  const response = await send('POST', inWorkspace('/calendar'), person.cookie);
  expect(response.statusCode).toBe(201);
  return new URL(response.json().address).pathname;
}
/** Like a calendar app: no cookie, and no other header. */
const open = (path: string) => sendRaw('GET', path, {});

async function change(task: Task, body: object) {
  const response = await send('PATCH', inWorkspace(`/tasks/${task.id}`), sara.cookie, body);
  expect(response.statusCode).toBe(204);
}
const titles = (file: string) =>
  [...file.matchAll(/^SUMMARY:(.*)\r$/gm)].map(([, title]) => title).sort();

it('shows your own open tasks on the day they will be finished, and the deadlines', async () => {
  const today = new Date().toISOString().slice(0, 10);
  const due = addWorkdays(addDays(today, 10), 0);
  const [film, cut, other, done, undated] = [
    await addTask('Film'),
    await addTask('Cut'),
    await addTask('Not mine'),
    await addTask('Done'),
    await addTask('No day'),
  ];
  const expected = addWorkdays(due, 2);
  await change(film, { dueOn: due, expectedOn: expected, assigneeId: lee.id });
  await change(cut, { dueOn: due, assigneeId: lee.id });
  await change(other, { dueOn: due, assigneeId: sara.id });
  await change(done, { dueOn: due, assigneeId: lee.id });
  await change(undated, { assigneeId: lee.id });
  await send('POST', inWorkspace(`/tasks/${done.id}/move`), lee.cookie, { status: 'done', afterId: null });
  await send('PATCH', inWorkspace(`/projects/${project.id}`), sara.cookie, { dueOn: due });

  const response = await open(await makeLink(lee));
  expect(response.statusCode).toBe(200);
  expect(response.headers['content-type']).toBe('text/calendar; charset=utf-8');
  expect(response.headers['cache-control']).toBe('private, no-store');
  expect(titles(response.body)).toEqual(['Cut', 'Film (2 days late)', 'Launch is due']);
  expect(response.body).toContain(`DTSTART;VALUE=DATE:${expected.replaceAll('-', '')}`);
});

it('is shown once, replaced by a new link, and gone after removing it', async () => {
  expect(await setting(lee)).toEqual({ createdAt: null });
  const first = await makeLink(lee);
  expect(await setting(lee)).toEqual({ createdAt: expect.any(String) });
  // Sara does not learn that Lee has one.
  expect(await setting(sara)).toEqual({ createdAt: null });
  const token = first.split('/').at(-1)!.replace('.ics', '');
  const { rows } = await rawSql({ workspaceId: workspace.id }, 'SELECT * FROM calendar_feeds');
  expect(JSON.stringify(rows)).not.toContain(token);

  const second = await makeLink(lee);
  expect((await open(first)).statusCode).toBe(404);
  expect((await open(second)).statusCode).toBe(200);

  expect((await send('DELETE', inWorkspace('/calendar'), lee.cookie)).statusCode).toBe(204);
  expect((await open(second)).statusCode).toBe(404);
  expect((await send('DELETE', inWorkspace('/calendar'), lee.cookie)).statusCode).toBe(404);
});

it('ends with the membership, also when that person comes back', async () => {
  const link = await makeLink(lee);
  await send('DELETE', inWorkspace(`/members/${lee.id}`), sara.cookie);
  expect((await open(link)).statusCode).toBe(404);
  await addMember(workspace, sara, lee, 'member');
  expect((await open(link)).statusCode).toBe(404);
});

it('knows nothing about your other workspaces', async () => {
  const elsewhere = await create(lee, 'Elsewhere');
  const { project: secret } = await createProject(elsewhere, lee, 'Secret');
  const body = { dueOn: '2030-01-31' };
  await send('PATCH', `/api/workspaces/${elsewhere.id}/projects/${secret.id}`, lee.cookie, body);
  expect((await open(await makeLink(lee))).body).not.toContain('Secret');
});

it('says the same for a wrong link and for nonsense', async () => {
  for (const file of ['x', `${'a'.repeat(43)}.ics`, '%00', "'.ics"]) {
    expect((await open(`/api/calendar/${file}`)).statusCode).toBe(404);
  }
  // Fastify itself refuses a part of an address that is longer than 100 letters.
  expect((await open(`/api/calendar/${'a'.repeat(200)}.ics`)).statusCode).toBe(414);
});
