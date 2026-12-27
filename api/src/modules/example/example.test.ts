import type { Member, Project, SuggestionList, Task, Workspace } from '@driftline/shared';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { closeAll, send, signUp, type Person } from '../../test/http.js';
import { rawSql } from '../../test/raw-sql.js';
import { people } from './content.js';

let mia: Person;
let workspace: Workspace;
const read = async (path: string, person = mia) =>
  (await send('GET', `/api/workspaces/${workspace.id}${path}`, person.cookie)).json();

beforeAll(async () => {
  mia = await signUp('Mia');
  const response = await send('POST', '/api/example-workspace', mia.cookie);
  expect(response.statusCode).toBe(201);
  workspace = response.json();
});
afterAll(closeAll);

it('needs a login', async () => {
  expect((await send('POST', '/api/example-workspace')).statusCode).toBe(401);
});

it('has teammates, two projects, a meeting with decisions, and one delay to decide', async () => {
  const members: Member[] = await read('/members');
  expect(members.map(({ name }) => name).sort()).toEqual([
    'Ananya Iyer',
    'Kavya Reddy',
    'Mia',
    'Rohan Mehta',
  ]);
  const projects: Project[] = await read('/projects');
  expect(projects).toMatchObject([
    { name: 'Crafts fair', taskCount: 3, doneCount: 0 },
    { name: 'Online shop', taskCount: 7, doneCount: 2 },
  ]);
  const { pending, decided }: SuggestionList = await read('/suggestions');
  expect(pending).toMatchObject([{ kind: 'delay', task: { title: 'Connect payments' } }]);
  expect(decided).toMatchObject([{ kind: 'meeting', status: 'approved' }]);
});

it('works like a real workspace: approving the delay moves the task', async () => {
  const [suggestion] = ((await read('/suggestions')) as SuggestionList).pending;
  const { id, expectedOn, projectId, task } = suggestion!;
  const approval = {
    kind: 'delay',
    expectedOn,
    seen: { dueOn: task!.dueOn, expectedOn: task!.expectedOn },
  };
  const url = `/api/workspaces/${workspace.id}/suggestions/${id}/approve`;
  expect((await send('POST', url, mia.cookie, approval)).statusCode).toBe(204);
  const tasks: Task[] = await read(`/projects/${projectId}/tasks`);
  expect(tasks.find(({ title }) => title === 'Connect payments')).toMatchObject({ expectedOn });
});

it('belongs to one person, although the teammates are in every example', async () => {
  const tom = await signUp('Tom');
  expect((await send('POST', '/api/example-workspace', tom.cookie)).statusCode).toBe(201);
  expect(await read('/members', tom)).toEqual({ message: 'Workspace not found.' });
  expect(await read('/members')).toHaveLength(4);
});

it('nobody can log in as a teammate, or sign up with the address', async () => {
  const { email, name } = people.ananya;
  const body = { email, name, password: 'a long test password' };
  expect((await send('POST', '/api/auth/sign-in/email', '', body)).statusCode).toBe(401);
  expect((await send('POST', '/api/auth/sign-up/email', '', body)).statusCode).toBe(422);
  const accounts = await rawSql({}, 'SELECT 1 FROM account WHERE user_id = $1', [people.ananya.id]);
  expect(accounts.rows).toEqual([]);
});
