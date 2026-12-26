import { randomUUID } from 'node:crypto';
import type { Approval, Suggestion, SuggestionList, Workspace } from '@driftline/shared';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { answerWith } from '../../test/fake-ai.js';
import { callHook, pullRequestEvent } from '../../test/github.js';
import { closeAll, create, createProject, send, signUp, type Person } from '../../test/http.js';
import { rawSql } from '../../test/raw-sql.js';

// Every change that began with the AI can be followed in the audit log: from the changed
// task to the suggestion, to the person who approved it, and to the words it came from.

let mia: Person;
let workspace: Workspace;
beforeAll(async () => {
  mia = await signUp('Mia');
  workspace = await create(mia, 'Traceable');
});
afterAll(closeAll);

const call = async (method: 'GET' | 'POST' | 'PATCH' | 'PUT', path: string, body?: object) => {
  const response = await send(method, `/api/workspaces/${workspace.id}${path}`, mia.cookie, body);
  expect(response.statusCode, `${method} ${path}: ${response.body}`).toBeLessThan(300);
  return response;
};
const pending = async (): Promise<Suggestion[]> =>
  ((await call('GET', '/suggestions')).json() as SuggestionList).pending;

it('has the whole way of every change, for all five kinds of suggestions', async () => {
  const { project, addTask } = await createProject(workspace, mia);
  const inProject = `/projects/${project.id}`;
  await call('PUT', '/ai', { isEnabled: true });
  const { id: auth } = await addTask('Auth');
  await call('PATCH', `/tasks/${auth}`, { startOn: '2030-01-07', dueOn: '2030-01-09' });
  await addTask('Launch');
  await addTask('Login');

  // A delay and a blocker, from two chat messages.
  const nothing = { certainty: 'sure', days_late: null, more_days: null, until: null, waits_for: null };
  for (const [body, found] of [
    ['Auth will be 3 days late', { task: 1, kind: 'delay', days_late: 3 }],
    ['Launch has to wait for Auth', { task: 2, kind: 'blocker', waits_for: 1 }],
  ] as const) {
    const before = (await pending()).length;
    answerWith({ found: [{ message: 1, quote: body, ...nothing, ...found }] });
    await call('POST', `${inProject}/messages`, { id: randomUUID(), body });
    await vi.waitFor(async () => expect(await pending()).toHaveLength(before + 1));
  }

  // A plan from a brief.
  answerWith({
    tasks: [
      { title: 'Draft', days: 2, owner: null, fixed_day: null, waits_for: [] },
      { title: 'Print', days: 1, owner: null, fixed_day: null, waits_for: [1] },
    ],
  });
  await call('POST', `${inProject}/plans`, { brief: 'Make a flyer', startOn: '2030-01-07' });

  // A meeting with a decision and a task.
  const document = { kind: 'meeting', title: 'Monday', body: 'We print in blue. Mia calls the printer.' };
  const { id: documentId } = (await call('POST', `${inProject}/documents`, document)).json();
  answerWith({
    decisions: [{ text: 'We print in blue.', quote: 'We print in blue.' }],
    tasks: [{ title: 'Call the printer', quote: 'Mia calls the printer.', owner: null, due: null }],
  });
  await call('POST', `/documents/${documentId}/read-meeting`, { heldOn: '2030-01-07' });

  // A merged pull request.
  await call('POST', `${inProject}/github`);
  const hook = (await call('GET', `${inProject}/github`)).json().connection;
  const merged = { title: 'Login (T-3)', state: 'closed', merged_at: '2027-01-07T10:00:00Z' };
  const news = await callHook(hook, 'pull_request', pullRequestEvent(merged));
  expect(news.statusCode).toBe(204);

  const suggestions = await pending();
  const kinds = suggestions.map(({ kind }) => kind);
  expect(kinds.sort()).toEqual(['blocker', 'delay', 'done', 'meeting', 'plan']);
  for (const suggestion of suggestions) {
    await call('POST', `/suggestions/${suggestion.id}/approve`, approvalOf(suggestion));
  }

  const { rows } = await rawSql(
    { userId: mia.id, workspaceId: workspace.id },
    `SELECT suggestions.kind,
            count(*) FILTER (WHERE action = 'suggestion.created')::int AS created,
            count(*) FILTER (WHERE action = 'suggestion.approved' AND actor_user_id = decided_by)::int AS approved,
            count(*) FILTER (WHERE after->>'suggestionId' = suggestions.id::text)::int AS changes
     FROM suggestions JOIN audit_log ON audit_log.entity_id = suggestions.id::text
       OR after->>'suggestionId' = suggestions.id::text
     GROUP BY suggestions.id ORDER BY suggestions.kind::text`,
  );
  expect(rows).toEqual([
    { kind: 'blocker', created: 1, approved: 1, changes: 1 },
    { kind: 'delay', created: 1, approved: 1, changes: 1 },
    { kind: 'done', created: 1, approved: 1, changes: 1 },
    { kind: 'meeting', created: 1, approved: 1, changes: 2 }, // a decision and a task
    { kind: 'plan', created: 1, approved: 1, changes: 2 }, // two tasks
  ]);

  // And the other way round: nothing else was changed by these five approvals.
  const others = await rawSql(
    { userId: mia.id, workspaceId: workspace.id },
    `SELECT action FROM audit_log WHERE after->>'suggestionId' IS NULL
       AND action <> 'suggestion.approved'
       AND request_id IN (SELECT request_id FROM audit_log WHERE action = 'suggestion.approved')`,
  );
  expect(others.rows).toEqual([]);
});

function approvalOf({ kind, expectedOn, task, plan, meeting }: Suggestion): Approval {
  switch (kind) {
    case 'delay':
      return {
        kind,
        expectedOn: expectedOn!,
        seen: { dueOn: task!.dueOn, expectedOn: task!.expectedOn },
      };
    case 'plan':
      return { kind, plan: plan! };
    case 'meeting':
      return { kind, meeting: meeting! };
    default:
      return { kind };
  }
}
