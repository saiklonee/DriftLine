import { randomUUID } from 'node:crypto';
import type { MessagePage, Project, Workspace } from '@driftline/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  addMember,
  closeAll,
  create,
  createProject,
  send,
  signUp,
  type Person,
} from '../../test/http.js';
import { rawSql } from '../../test/raw-sql.js';

let sara: Person; // owner
let lee: Person; // member
let kim: Person; // member
let workspace: Workspace;
let project: Project;

beforeAll(async () => {
  [sara, lee, kim] = await Promise.all([signUp('Sara'), signUp('Lee'), signUp('Kim')]);
  workspace = await create(sara, 'Chat');
  await addMember(workspace, sara, lee, 'member');
  await addMember(workspace, sara, kim, 'member');
});
beforeEach(async () => {
  ({ project } = await createProject(workspace, sara));
});
afterAll(closeAll);

const chatUrl = () => `/api/workspaces/${workspace.id}/projects/${project.id}/messages`;

async function say(body: string, id = randomUUID()) {
  expect((await send('POST', chatUrl(), lee.cookie, { id, body })).statusCode).toBe(204);
  return id;
}

async function read(before?: string | null): Promise<MessagePage> {
  return (await send('GET', chatUrl() + (before ? `?before=${before}` : ''), kim.cookie)).json();
}

it('shows messages newest first, with who wrote them', async () => {
  await say('Hello');
  await say('Tiles come on Friday');
  expect((await read()).messages).toMatchObject([
    { body: 'Tiles come on Friday', authorName: 'Lee' },
    { body: 'Hello' },
  ]);
});

it('adds a message once, however often it is sent', async () => {
  const id = randomUUID();
  // The last two at the same moment.
  await say('Hello', id);
  await Promise.all([say('Hello', id), say('Hello', id)]);
  expect((await read()).messages).toHaveLength(1);
  const { rows } = await rawSql(
    { workspaceId: workspace.id },
    'SELECT action FROM audit_log WHERE entity_id = $1',
    [id],
  );
  expect(rows).toEqual([{ action: 'message.sent' }]);
});

it('gives every message exactly once, page by page, while people keep writing', async () => {
  await rawSql(
    { workspaceId: workspace.id },
    `INSERT INTO messages (id, workspace_id, project_id, author_id, body)
     SELECT gen_random_uuid(), $1, $2, $3, 'x' FROM generate_series(1, 90)`,
    [workspace.id, project.id, lee.id],
  );
  const first = await read();
  await say('Something new');
  const second = await read(first.nextCursor);
  const third = await read(second.nextCursor);
  expect([first, second, third].map((page) => page.messages.length)).toEqual([40, 40, 10]);
  expect(third.nextCursor).toBeNull();
  const ids = [first, second, third].flatMap((page) => page.messages.map((message) => message.id));
  expect(new Set(ids).size).toBe(90);
});

it('can be deleted by the author and by an owner, but not by another member', async () => {
  for (const [person, status] of [[kim, 403], [lee, 204], [sara, 204]] as const) {
    const id = await say('Delete me');
    const url = `/api/workspaces/${workspace.id}/messages/${id}`;
    expect((await send('DELETE', url, person.cookie)).statusCode).toBe(status);
    const { messages } = await read();
    expect(messages.some((message) => message.id === id)).toBe(status === 403);
  }
});

it('tells the others when someone last wrote, but not the writer', async () => {
  await say('Hello');
  const lastMessageAt = async (person: Person) => {
    const url = `/api/workspaces/${workspace.id}/projects`;
    const projects: Project[] = (await send('GET', url, person.cookie)).json();
    return projects.find((item) => item.id === project.id)!.lastMessageAt;
  };
  expect(await lastMessageAt(kim)).toEqual((await read()).messages[0]!.createdAt);
  expect(await lastMessageAt(lee)).toBeNull();
});

describe('mentions', () => {
  const mentionsOf = async (person: Person) =>
    (await send('GET', `/api/workspaces/${workspace.id}/mentions`, person.cookie)).json();

  it('are saved with the message, and shown to the person', async () => {
    const id = await say('@Kim, can you ask @Sara? @Lee');
    const [message] = (await read()).messages;
    // Lee wrote it. Mentioning yourself is not news.
    expect(message!.mentions.map(({ name }) => name).sort()).toEqual(['Kim', 'Sara']);
    expect((await mentionsOf(kim))[0]).toMatchObject({
      id,
      projectId: project.id,
      authorName: 'Lee',
      body: '@Kim, can you ask @Sara? @Lee',
    });
    expect(await mentionsOf(lee)).toEqual([]);
  });

  it('stay readable when the person takes another name', async () => {
    const zoe = await signUp('Zoe');
    await addMember(workspace, sara, zoe, 'member');
    await say('Thanks @Zoe');
    await send('POST', '/api/auth/update-user', zoe.cookie, { name: 'Zoe Miller' });
    expect((await read()).messages[0]!.mentions).toEqual([{ userId: zoe.id, name: 'Zoe' }]);
    expect(await mentionsOf(zoe)).toHaveLength(1);
  });

  it('are saved once, however often the message is sent', async () => {
    const before = (await mentionsOf(kim)).length;
    const id = await say('@Kim hello');
    await say('@Kim hello', id);
    expect(await mentionsOf(kim)).toHaveLength(before + 1);
  });

  it('disappear with the message', async () => {
    const before = await mentionsOf(kim);
    const id = await say('@Kim never mind');
    await send('DELETE', `/api/workspaces/${workspace.id}/messages/${id}`, lee.cookie);
    expect(await mentionsOf(kim)).toEqual(before);
  });

  it('do not reach someone who is not in the workspace', async () => {
    const tom = await signUp('Tom');
    await say('Is @Tom coming?');
    expect((await read()).messages[0]!.mentions).toEqual([]);
    expect((await mentionsOf(tom)).message).toBe('Workspace not found.');
  });
});
