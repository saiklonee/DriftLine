import type { ProjectWeek } from '@driftline/shared';
import { afterAll, expect, it } from 'vitest';
import { closeAll, create, createProject, send, signUp } from '../../test/http.js';

afterAll(closeAll);

const DAY_MS = 86_400_000;
const today = new Date().toISOString().slice(0, 10);
const inDays = (days: number) => new Date(Date.now() + days * DAY_MS).toISOString();
const dayIn = (days: number) => inDays(days).slice(0, 10);

it('tells what happened, what is late and what comes next', async () => {
  const eva = await signUp('Eva');
  const workspace = await create(eva, 'Week');
  const { project, addTask } = await createProject(workspace, eva);
  await createProject(workspace, eva, 'Nothing happens here');
  const base = `/api/workspaces/${workspace.id}`;
  const change = (id: string, body: object) => send('PATCH', `${base}/tasks/${id}`, eva.cookie, body);
  const move = (id: string, status: string) =>
    send('POST', `${base}/tasks/${id}/move`, eva.cookie, { status, afterId: null });
  const week = async (from = inDays(-6), to = inDays(1)): Promise<ProjectWeek[]> => {
    const response = await send('GET', `${base}/week?from=${from}&to=${to}&today=${today}`, eva.cookie);
    expect(response.statusCode).toBe(200);
    return response.json();
  };

  const late = await addTask('Late one');
  await change(late.id, { dueOn: '2020-01-01', assigneeId: eva.id });
  const next = await addTask('Next one');
  await change(next.id, { dueOn: dayIn(3) });
  await change(next.id, { startOn: dayIn(3) });
  const far = await addTask('Far away');
  await change(far.id, { dueOn: dayIn(60) });
  const finished = await addTask('Finished one');
  await move(finished.id, 'done');
  const again = await addTask('Not finished after all');
  await move(again.id, 'done');
  await move(again.id, 'todo');
  const deleted = await addTask('Deleted one');
  await move(deleted.id, 'done');
  await send('DELETE', `${base}/tasks/${deleted.id}`, eva.cookie);

  const [first, ...others] = await week();
  // A project where nothing happened is not in the list.
  expect(others).toEqual([]);
  expect(first).toMatchObject({
    projectId: project.id,
    addedCount: 5,
    finished: [{ number: finished.number, title: 'Finished one', assigneeName: null }],
    moved: [],
    late: [{ number: late.number, title: 'Late one', assigneeName: 'Eva' }],
    next: [{ number: next.number, title: 'Next one', dueOn: dayIn(3) }],
  });

  // From here on is a week of its own. In it, one task gets later and one gets earlier.
  const from = new Date().toISOString();
  await change(next.id, { expectedOn: dayIn(20) });
  await change(next.id, { expectedOn: dayIn(30) });
  await change(far.id, { dueOn: dayIn(50) });
  const [second] = await week(from);
  expect(second).toMatchObject({ addedCount: 0, finished: [] });
  expect(second?.moved).toEqual([
    { number: next.number, title: 'Next one', assigneeName: null, fromDay: dayIn(3), toDay: dayIn(30) },
  ]);

  // A week that is over does not say what is late today, and knows nothing of today.
  expect(await week(inDays(-9), inDays(-3))).toEqual([]);
});

it('refuses more than one week, and a week that ends before it starts', async () => {
  const eva = await signUp('Eva');
  const workspace = await create(eva, 'Week');
  for (const [from, to] of [
    [inDays(-20), inDays(0)],
    [inDays(1), inDays(0)],
  ]) {
    const url = `/api/workspaces/${workspace.id}/week?from=${from}&to=${to}&today=${today}`;
    expect((await send('GET', url, eva.cookie)).statusCode).toBe(400);
  }
});
