import type { LiveMessage, Project, Workspace } from '@driftline/shared';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WebSocket } from 'ws';
import {
  addMember,
  closeAll,
  create,
  createProject,
  openLive,
  send,
  signUp,
  type Person,
} from '../test/http.js';
import { appPool, holdWorkspace, rawSql } from '../test/raw-sql.js';

let sara: Person;
let lee: Person;
let workspace: Workspace;
let project: Project;
let open: WebSocket[] = [];

beforeAll(async () => {
  [sara, lee] = await Promise.all([signUp('Sara'), signUp('Lee')]);
});
beforeEach(async () => {
  workspace = await create(sara, 'Live');
  await addMember(workspace, sara, lee, 'member');
  ({ project } = await createProject(workspace, sara)); // this is change 2
});
afterEach(() => {
  for (const socket of open) socket.terminate();
  open = [];
});
afterAll(closeAll);

/** Connects, and remembers everything the server says. */
async function connect(person: Person, options?: Parameters<typeof openLive>[2]) {
  const socket = await openLive(workspace, person, options);
  open.push(socket);
  const heard: LiveMessage[] = [];
  let closeCode: number | undefined;
  socket.on('message', (data) => heard.push(JSON.parse(String(data))));
  socket.on('close', (code) => (closeCode = code));
  return {
    socket,
    heard,
    seqs: () =>
      heard.flatMap((message) =>
        message.type === 'changes' ? message.changes.map((change) => change.seq) : [],
      ),
    people: () => heard.findLast((message) => message.type === 'people')?.people,
    closeCode: () => closeCode,
  };
}

const rename = (name: string) =>
  send('PATCH', `/api/workspaces/${workspace.id}/projects/${project.id}`, sara.cookie, { name });

describe('who may listen', () => {
  it('refuses an outsider, someone who is logged out, and another website', async () => {
    const tom = await signUp('Tom');
    await expect(connect(tom)).rejects.toThrow('404');
    await expect(connect({ ...tom, cookie: '' })).rejects.toThrow('401');
    await expect(connect(sara, { origin: 'https://evil.example' })).rejects.toThrow('403');
  });

  it('sends nothing from another workspace', async () => {
    const live = await connect(sara, { after: 2 });
    const other = await create(sara, 'Other');
    await createProject(other, sara);
    await rename('Mine');
    await vi.waitFor(() => expect(live.seqs()).toContain(3));
    expect(live.seqs()).toEqual([3]);
  });

  it.each(['removed', 'left'])('ends at once for someone who was %s', async (how) => {
    const live = await connect(lee);
    const url = `/api/workspaces/${workspace.id}/members/${lee.id}`;
    await send('DELETE', url, how === 'left' ? lee.cookie : sara.cookie);
    await vi.waitFor(() => expect(live.closeCode()).toBe(1008));
    await expect(connect(lee)).rejects.toThrow('404');
  });

  it('ends for everyone when the workspace is deleted', async () => {
    const live = await connect(lee);
    const body = { confirmName: 'Live' };
    await send('DELETE', `/api/workspaces/${workspace.id}`, sara.cookie, body);
    await vi.waitFor(() => expect(live.closeCode()).toBe(1008));
  });

  it('ends for someone who sends something else than their project', async () => {
    const live = await connect(lee);
    live.socket.send('{"projectId":"everything"}');
    await vi.waitFor(() => expect(live.closeCode()).toBe(1008));
  });
});

describe('changes', () => {
  it('arrive with their number and what they are about, but without the content', async () => {
    const live = await connect(lee, { after: 2 });
    await rename('Secret name');
    await vi.waitFor(() => expect(live.seqs()).toEqual([3]));
    expect(live.heard).toContainEqual({
      type: 'changes',
      changes: [{ seq: 3, action: 'project.changed', projectId: project.id, taskId: null }],
    });
    expect(JSON.stringify(live.heard)).not.toContain('Secret');
  });

  it('are not sent when the change was undone', async () => {
    const live = await connect(lee, { after: 2 });
    const failed = rawSql(
      { userId: sara.id, workspaceId: workspace.id },
      `WITH notice AS (SELECT pg_notify('driftline_live', $1)) SELECT 1 / 0 FROM notice`,
      [JSON.stringify({ type: 'change', workspaceId: workspace.id, change: { seq: 99 } })],
    );
    await expect(failed).rejects.toThrow('division by zero');
    await rename('Real');
    await vi.waitFor(() => expect(live.seqs()).toEqual([3]));
  });

  it('that were missed while away are sent first, without gaps', async () => {
    const before = await connect(lee, { after: 2 });
    await rename('Seen');
    await vi.waitFor(() => expect(before.seqs()).toEqual([3]));
    before.socket.terminate();
    await rename('Missed');
    await rename('Missed as well');

    const after = await connect(lee, { after: 3 });
    await rename('Live again');
    await vi.waitFor(() => expect(after.seqs()).toEqual([4, 5, 6]));
  });

  it('are never lost when they are saved at the very moment of connecting', async () => {
    const saving = Promise.all(Array.from({ length: 20 }, (_, i) => rename(`Name ${i}`)));
    const connected = [];
    for (let i = 0; i < 5; i += 1) connected.push(await connect(lee, { after: 2 }));
    await saving;
    const everything = Array.from({ length: 20 }, (_, i) => i + 3);
    for (const live of connected) {
      // One that comes twice is fine. The browser skips numbers it has seen.
      await vi.waitFor(() =>
        expect([...new Set(live.seqs())].sort((a, b) => a - b)).toEqual(everything),
      );
    }
  });

  it('get their numbers in the order in which they are saved', async () => {
    const hold = await holdWorkspace(workspace.id);
    const waiting = rename('Waits for its turn');
    await hold.client.query('UPDATE workspaces SET last_change = last_change + 1');
    await hold.release();
    await waiting;
    const { rows } = await rawSql(
      { workspaceId: workspace.id },
      'SELECT max(seq)::int AS last FROM audit_log',
    );
    expect(rows).toEqual([{ last: 4 }]);
  });

  it('are not listed one by one after a very long time away', async () => {
    await rawSql(
      { userId: sara.id, workspaceId: workspace.id },
      `INSERT INTO audit_log (workspace_id, actor_user_id, action, entity_type, entity_id, seq)
       SELECT $1, $2, 'workspace.renamed', 'workspace', 'any', n FROM generate_series(3, 250) AS n`,
      [workspace.id, sara.id],
    );
    await rawSql({ workspaceId: workspace.id }, 'UPDATE workspaces SET last_change = 250');
    const live = await connect(lee, { after: 2 });
    await vi.waitFor(() => expect(live.heard).toContainEqual({ type: 'start-over', seq: 250 }));
    expect(live.seqs()).toEqual([]);
  });
});

describe('who is here', () => {
  it('shows each person once, with the project they look at, until they leave', async () => {
    const mine = await connect(sara);
    const lees = await connect(lee);
    const secondTab = await connect(lee);
    lees.socket.send(JSON.stringify({ projectId: project.id }));
    await vi.waitFor(() =>
      expect(mine.people()).toEqual([
        { userId: sara.id, projectId: null },
        { userId: lee.id, projectId: project.id },
      ]),
    );
    lees.socket.terminate();
    secondTab.socket.terminate();
    await vi.waitFor(
      () => expect(mine.people()).toEqual([{ userId: sara.id, projectId: null }]),
      { timeout: 5000 },
    );
  }, 10_000);
});

it('asks everyone to connect again when the line to the database is cut', async () => {
  const live = await connect(lee, { after: 2 });
  await vi.waitFor(() => expect(live.people()).toHaveLength(1));
  // Ends the connection that listens, as a restart of the database would.
  await appPool.query(
    `SELECT pg_terminate_backend(pid) FROM pg_stat_activity
     WHERE query LIKE 'LISTEN%' OR query LIKE 'SELECT pg_notify%$1, $2%'`,
  );
  await vi.waitFor(() => expect(live.closeCode()).toBe(1012));
  await rename('While nobody was listening');
  const again = await connect(lee, { after: 2 });
  await vi.waitFor(() => expect(again.seqs()).toEqual([3]));
});
