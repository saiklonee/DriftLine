import type { AuditPage, Project, Role, Workspace } from '@driftline/shared';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  addMember,
  closeAll,
  create,
  PICTURE,
  send,
  signUp,
  type Person,
} from '../../test/http.js';
import { appPool, rawSql, waitUntilBlockedBy } from '../../test/raw-sql.js';

let sara: Person;
let lee: Person;
let workspace: Workspace;

beforeAll(async () => {
  [sara, lee] = await Promise.all([signUp('Sara'), signUp('Lee')]);
  workspace = await create(sara, 'Work');
});
afterAll(closeAll);

const projectsUrl = (inside = workspace) => `/api/workspaces/${inside.id}/projects`;
const projectUrl = (project: Project) => `${projectsUrl()}/${project.id}`;

async function add(name: string, dueOn: string | null = null, inside = workspace) {
  const response = await send('POST', projectsUrl(inside), sara.cookie, { name, dueOn });
  expect(response.statusCode).toBe(201);
  return response.json() as Project;
}

async function find(project: Project): Promise<Project | undefined> {
  const list: Project[] = (await send('GET', projectsUrl(), sara.cookie)).json();
  return list.find((item) => item.id === project.id);
}

/** What the audit log says about one project, oldest first. */
async function history(project: Project) {
  const { rows } = await rawSql(
    { workspaceId: workspace.id },
    `SELECT action, before, after FROM audit_log WHERE entity_id = $1 ORDER BY created_at`,
    [project.id],
  );
  return rows;
}

describe('creating a project', () => {
  it('lists it for everyone in the workspace, and records it', async () => {
    const project = await add('  Website  ', '2030-01-31');
    expect(project).toEqual({
      id: expect.any(String),
      name: 'Website',
      slug: 'website',
      image: null,
      dueOn: '2030-01-31',
      managerId: null,
      taskCount: 0,
      doneCount: 0,
      lastMessageAt: null,
    });

    const member = await signUp('Mia');
    await addMember(workspace, sara, member, 'member');
    expect((await send('GET', projectsUrl(), member.cookie)).json()).toContainEqual(project);
    expect(await history(project)).toEqual([
      {
        action: 'project.created',
        before: null,
        after: { name: 'Website', slug: 'website', dueOn: '2030-01-31' },
      },
    ]);
  });

  it('gives each project its own address inside a workspace', async () => {
    // At the same moment, so looking for a free address first would not be enough.
    const same = await Promise.all([add('App'), add('App')]);
    expect(same.map((project) => project.slug).sort()).toEqual([
      'app',
      expect.stringMatching(/^app-[0-9a-f]{6}$/),
    ]);
    // Another workspace has its own addresses.
    expect((await add('App', null, await create(sara, 'Elsewhere'))).slug).toBe('app');
  });

  it.each([
    [{ name: ' ', dueOn: null }, 'Enter a name.'],
    [{ name: 'x', dueOn: '2030-02-30' }, 'Choose a real date.'],
    [{ name: 'x', dueOn: 'tomorrow' }, 'Choose a real date.'],
    [{ name: 'x', dueOn: '0027-01-01' }, 'Choose a year from 2000 to 2099.'],
  ])('refuses %j', async (body, message) => {
    const response = await send('POST', projectsUrl(), sara.cookie, body);
    expect([response.statusCode, response.json()]).toEqual([400, { message }]);
  });
});

describe('changing a project', () => {
  it('changes only the fields you send, and keeps the address', async () => {
    const project = await add('Before', '2030-01-31');
    const change = (body: object) => send('PATCH', projectUrl(project), sara.cookie, body);

    expect((await change({ name: 'After' })).statusCode).toBe(204);
    expect(await find(project)).toEqual({ ...project, name: 'After' });
    expect((await change({ dueOn: null })).statusCode).toBe(204);
    expect(await find(project)).toEqual({ ...project, name: 'After', dueOn: null });

    expect((await history(project)).slice(1)).toEqual([
      { action: 'project.changed', before: { name: 'Before' }, after: { name: 'After' } },
      { action: 'project.changed', before: { dueOn: '2030-01-31' }, after: { dueOn: null } },
    ]);
  });

  it('chooses a manager from the members, and records the names', async () => {
    const project = await add('Managed');
    const tom = await signUp('Tom');
    const setManager = (managerId: string | null) =>
      send('PATCH', projectUrl(project), sara.cookie, { managerId });
    expect((await setManager(tom.id)).statusCode).toBe(400); // not in this workspace

    await addMember(workspace, sara, tom, 'member');
    expect((await setManager(tom.id)).statusCode).toBe(204);
    expect(await find(project)).toEqual({ ...project, managerId: tom.id });
    // Managing the tasks is not managing the project itself.
    const response = await send('PATCH', projectUrl(project), tom.cookie, { managerId: null });
    expect(response.statusCode).toBe(403);

    // When Tom leaves, the project has no manager any more.
    const tomsUrl = `/api/workspaces/${workspace.id}/members/${tom.id}`;
    expect((await send('DELETE', tomsUrl, tom.cookie)).statusCode).toBe(204);
    expect(await find(project)).toEqual(project);
    expect((await history(project)).slice(1)).toEqual([
      {
        action: 'project.changed',
        before: { managerId: null, manager: null },
        after: { managerId: tom.id, manager: 'Tom' },
      },
      {
        action: 'project.changed',
        before: { managerId: tom.id, manager: 'Tom' },
        after: { managerId: null, manager: null },
      },
    ]);
  });

  it('records nothing when nothing is different', async () => {
    const project = await add('Same');
    const body = { name: 'Same', dueOn: null };
    expect((await send('PATCH', projectUrl(project), sara.cookie, body)).statusCode).toBe(204);
    expect(await history(project)).toHaveLength(1);
  });

  it('saves and removes a picture, without copying it into the history', async () => {
    const project = await add('Picture');
    const url = `${projectUrl(project)}/image`;
    expect((await send('PUT', url, sara.cookie, { image: PICTURE })).statusCode).toBe(204);
    expect((await find(project))?.image).toBe(PICTURE);
    expect((await send('PUT', url, sara.cookie, { image: null })).statusCode).toBe(204);
    expect((await find(project))?.image).toBeNull();
    expect((await history(project)).slice(1)).toMatchObject([
      { before: { hasImage: false }, after: { hasImage: true } },
      { before: { hasImage: true }, after: { hasImage: false } },
    ]);

    const link = { image: 'https://example.com/track.png' };
    expect((await send('PUT', url, sara.cookie, link)).statusCode).toBe(400);
  });
});

describe('deleting a project', () => {
  it('hides it, refuses more changes, and keeps its row and history', async () => {
    const project = await add('Goodbye');
    const url = projectUrl(project);
    expect((await send('DELETE', url, sara.cookie)).statusCode).toBe(204);
    expect(await find(project)).toBeUndefined();
    expect((await send('PATCH', url, sara.cookie, { name: 'Back' })).statusCode).toBe(404);
    expect((await send('DELETE', url, sara.cookie)).statusCode).toBe(404);

    const { rows } = await rawSql(
      { workspaceId: workspace.id },
      'SELECT name FROM projects WHERE id = $1 AND deleted_at IS NOT NULL',
      [project.id],
    );
    expect(rows).toEqual([{ name: 'Goodbye' }]);
    expect((await history(project)).map((row) => row.action)).toEqual([
      'project.created',
      'project.deleted',
    ]);
  });

  it('waits for someone who is already deleting it, then answers 404', async () => {
    const project = await add('Twice');
    const first = await appPool.connect();
    await first.query('BEGIN');
    await first.query(`SELECT set_config('app.workspace_id', $1, true)`, [workspace.id]);
    await first.query('SELECT FROM workspaces FOR UPDATE'); // every change starts with this
    await first.query('UPDATE projects SET deleted_at = now() WHERE id = $1', [project.id]);

    const second = send('PATCH', projectUrl(project), sara.cookie, { name: 'Too late' });
    await waitUntilBlockedBy(first);
    await first.query('COMMIT');
    first.release();
    expect((await second).statusCode).toBe(404);
  });
});

describe('who may change projects', () => {
  it.each<[Role, number, number]>([
    ['member', 403, 403],
    ['admin', 201, 204],
    ['owner', 201, 204],
  ])('%s: create answers %i, the rest answers %i', async (role, created, changed) => {
    const person = await signUp(role);
    await addMember(workspace, sara, person, role);
    const project = await add('Roles');
    const url = projectUrl(project);
    const body = { name: 'Mine', dueOn: null };

    const status = async (request: ReturnType<typeof send>) => (await request).statusCode;
    expect(await status(send('POST', projectsUrl(), person.cookie, body))).toBe(created);
    expect(await status(send('PATCH', url, person.cookie, body))).toBe(changed);
    expect(await status(send('PUT', `${url}/image`, person.cookie, { image: PICTURE }))).toBe(changed);
    expect(await status(send('DELETE', url, person.cookie))).toBe(changed);
    expect(await history(project)).toHaveLength(role === 'member' ? 1 : 4);
  });

  it("cannot reach another workspace's project through your own workspace", async () => {
    const project = await add('Private');
    const own = await create(lee, 'Lee only');
    const url = `${projectsUrl(own)}/${project.id}`;
    const hidden = await send('PATCH', url, lee.cookie, { name: 'Hacked' });
    const missing = await send('PATCH', `${projectsUrl(own)}/${randomUUID()}`, lee.cookie, {
      name: 'Hacked',
    });
    expect([hidden.statusCode, hidden.json()]).toEqual([404, { message: 'Project not found.' }]);
    expect(missing.json()).toEqual(hidden.json());
    expect((await send('DELETE', url, lee.cookie)).statusCode).toBe(404);
    expect(await find(project)).toEqual(project);
  });
});

it('shows the name a project has now in the audit log, also after it is deleted', async () => {
  const own = await create(sara, 'History');
  const project = await add('Old name', null, own);
  const url = `${projectsUrl(own)}/${project.id}`;
  await send('PATCH', url, sara.cookie, { name: 'New name' });
  await send('DELETE', url, sara.cookie);
  const page: AuditPage = (
    await send('GET', `/api/workspaces/${own.id}/audit`, sara.cookie)
  ).json();
  expect(page.entries.map((entry) => [entry.action, entry.projectName])).toEqual([
    ['project.deleted', 'New name'],
    ['project.changed', 'New name'],
    ['project.created', 'New name'],
    ['workspace.created', null],
  ]);
});
