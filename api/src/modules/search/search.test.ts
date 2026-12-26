import { randomUUID } from 'node:crypto';
import type { FoundList, Workspace } from '@driftline/shared';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as model from '../../search/embed.js';
import { fillSearch } from '../../search/fill.js';
import { closeAll, create, createProject, send, signUp, type Person } from '../../test/http.js';
import { rawSql } from '../../test/raw-sql.js';
import { mergeByPlace, type Piece } from './merge.js';
import { haveSameNumbers } from './same-task.js';
import { excerpt } from './service.js';

// This file uses the real model, so it checks what people will really see.

let nora: Person;
let workspace: Workspace;
let projectId: string;
let base: string;

beforeAll(async () => {
  process.env.SEARCH_BY_MEANING = 'on';
  nora = await signUp('Nora');
  workspace = await create(nora, 'Search');
  const { project, addTask } = await createProject(workspace, nora, 'Shop');
  projectId = project.id;
  base = `/api/workspaces/${workspace.id}`;
  const task = await addTask('Login page is broken after the redirect');
  await addTask('Book the photographer');
  await addTask('Order 100% cotton shirts');
  await send('POST', `${base}/tasks/${task.id}/comments`, nora.cookie, {
    body: 'The invoice INV-2041 is attached.',
  });
  await send('POST', `${base}/projects/${projectId}/messages`, nora.cookie, {
    id: randomUUID(),
    body: 'We ran out of money for advertising this month.',
  });
  await send('POST', `${base}/projects/${projectId}/documents`, nora.cookie, {
    kind: 'doc',
    title: 'How we ship parcels',
    // About 1,000 characters, so the second paragraph is in the second piece.
    body: `${'Parcels leave every morning. '.repeat(36)}\n\nReturns are free for thirty days. Customers print a label, put the goods into the old box and bring it to any post office.`,
  });
  await fillSearch(nora.id, workspace.id);
});
afterAll(async () => {
  process.env.SEARCH_BY_MEANING = 'off';
  await closeAll();
});

async function find(text: string, person = nora): Promise<FoundList> {
  const response = await send('GET', `${base}/search?q=${encodeURIComponent(text)}`, person.cookie);
  expect(response.statusCode).toBe(200);
  return response.json();
}
const titles = ({ results }: FoundList) => results.map(({ kind, title }) => `${kind}: ${title}`);

describe('finding things', () => {
  it.each([
    ['by meaning, without one common word', 'users cannot sign in', 'task'],
    ['by meaning in the chat', 'budget for ads is used up', 'message'],
    ['by a code', 'INV-2041', 'comment'],
    ['by a part of a word', 'photog', 'task'],
    ['at the end of a long document', 'can I return an order', 'document'],
    ['with signs that mean something in SQL', '100%', 'task'],
  ])('works %s', async (_name, text, kind) => {
    const { results, byMeaning } = await find(text);
    expect(byMeaning).toBe(true);
    expect(results[0]?.kind).toBe(kind);
  });

  it('gives everything that a link to the source needs', async () => {
    const [comment] = (await find('INV-2041')).results;
    expect(comment).toMatchObject({
      title: 'Login page is broken after the redirect',
      text: 'The invoice INV-2041 is attached.',
      projectName: 'Shop',
      projectSlug: 'shop',
      taskNumber: 1,
    });
    const [document] = (await find('returns are free')).results;
    expect(document).toMatchObject({ kind: 'document', title: 'How we ship parcels' });
    expect(document?.documentId).toBe(document?.id);
    expect(document?.text).toContain('Returns are free for thirty days.');
  });

  it('finds nothing for something else', async () => {
    expect((await find('quantum physics of black holes')).results).toEqual([]);
  });

  it.each(['""', 'a & | !', "'; DROP TABLE tasks", '((', '\\'.repeat(3)])(
    'does not break with %s',
    async (text) => {
      await find(text);
    },
  );

  it('refuses a search that is empty or far too long', async () => {
    for (const q of ['', ' ', 'x'.repeat(201)]) {
      const response = await send('GET', `${base}/search?q=${q}`, nora.cookie);
      expect(response.statusCode).toBe(400);
    }
  });

  it('never shows anything of another workspace', async () => {
    const other = await signUp('Olaf');
    const theirs = await create(other, 'Other');
    const { addTask } = await createProject(theirs, other, 'Secret');
    await addTask('Login page is broken here too');
    await fillSearch(other.id, theirs.id);
    const { results } = await find('login page is broken');
    expect(new Set(results.map((found) => found.projectName))).toEqual(new Set(['Shop']));
  });
});

describe('keeping up', () => {
  it('finds a new text at once by its words, and forgets it when it is deleted', async () => {
    const id = randomUUID();
    const url = `${base}/projects/${projectId}/messages`;
    await send('POST', url, nora.cookie, { id, body: 'The zeppelin lands at noon.' });
    expect(titles(await find('zeppelin'))).toEqual(['message: Nora']);
    await send('DELETE', `${base}/messages/${id}`, nora.cookie);
    expect((await find('zeppelin')).results).toEqual([]);
    expect(titles(await find('an airship arrives'))).not.toContain('message: Nora');
  });

  it('makes the embedding again when a text changes, and only then', async () => {
    const { addTask } = await createProject(workspace, nora, 'Changing');
    const { id } = await addTask('Water the plants');
    await fillSearch(nora.id, workspace.id);
    const here = { userId: nora.id, workspaceId: workspace.id };
    const read = async () =>
      (await rawSql(here, 'SELECT embedding FROM search_items WHERE item_id = $1', [id])).rows[0]
        .embedding as string | null;
    const first = await read();
    expect(first).not.toBeNull();

    // Without the model for a moment, so that we see what the trigger does by itself.
    process.env.SEARCH_BY_MEANING = 'off';
    await send('PATCH', `${base}/tasks/${id}`, nora.cookie, { dueOn: '2030-01-01' });
    expect(await read()).toBe(first);
    await send('PATCH', `${base}/tasks/${id}`, nora.cookie, { title: 'Pay the rent' });
    expect(await read()).toBeNull();
    process.env.SEARCH_BY_MEANING = 'on';

    // A search goes on with what a crash left behind.
    await find('anything');
    await vi.waitFor(async () => expect(await read()).not.toBeNull(), { timeout: 5000 });
  });

  it('still finds words when the model cannot be loaded', async () => {
    const embed = vi.spyOn(model, 'embed').mockRejectedValue(new Error('No model'));
    const found = await find('photographer');
    expect(found.byMeaning).toBe(false);
    expect(titles(found)).toEqual(['task: Book the photographer']);
    embed.mockRestore();
  });

  it('hides everything of a deleted project', async () => {
    const { project, addTask } = await createProject(workspace, nora, 'Gone');
    await addTask('Polish the trombone');
    expect((await find('trombone')).results).toHaveLength(1);
    await send('DELETE', `${base}/projects/${project.id}`, nora.cookie);
    expect((await find('trombone')).results).toEqual([]);
  });
});

describe('double tasks', () => {
  const similar = async (title: string) => {
    const url = `${base}/projects/${projectId}/similar-tasks?title=${encodeURIComponent(title)}`;
    return (await send('GET', url, nora.cookie)).json();
  };

  it('knows a task that means the same, but not one that is only near', async () => {
    expect(await similar('Reserve the photographer')).toEqual([
      { number: 2, title: 'Book the photographer' },
    ]);
    expect(await similar('Pay the accountant')).toEqual([]);
  });

  it('gives no hint for a task that is done', async () => {
    const { project, addTask } = await createProject(workspace, nora, 'Done');
    await addTask('Paint the fence', 'done');
    await fillSearch(nora.id, workspace.id);
    const url = `${base}/projects/${project.id}/similar-tasks?title=Paint+the+fence`;
    expect((await send('GET', url, nora.cookie)).json()).toEqual([]);
  });

  it('never mixes up two numbers', () => {
    expect(haveSameNumbers('Chapter 1', 'Chapter 2')).toBe(false);
    expect(haveSameNumbers('Write chapter 1', 'Chapter 1')).toBe(true);
    expect(haveSameNumbers('Fix the login', 'Repair the login')).toBe(true);
  });
});

describe('one order for two lists', () => {
  const piece = (itemId: string, text = ''): Piece => ({ kind: 'task', itemId, text });
  const order = (...lists: Piece[][]) => mergeByPlace(...lists).map(({ itemId }) => itemId);

  it('puts first what stands in both', () => {
    expect(order([piece('a'), piece('b')], [piece('c'), piece('b')])).toEqual(['b', 'a', 'c']);
  });

  it('counts a long document only once, with its best piece', () => {
    const long = [piece('a', 'best'), piece('a', 'second'), piece('b')];
    expect(mergeByPlace(long)).toEqual([piece('a', 'best'), piece('b')]);
  });
});

describe('the excerpt', () => {
  it('shows the place where the word stands', () => {
    const text = `${'Some words before. '.repeat(20)}The needle is here.${' More words.'.repeat(30)}`;
    const found = excerpt(text, 'needle');
    expect(found).toContain('The needle is here.');
    expect(found.startsWith('…')).toBe(true);
    expect(found.endsWith('…')).toBe(true);
    expect(found.length).toBeLessThanOrEqual(182);
  });

  it('starts at the beginning when only the meaning fits', () => {
    expect(excerpt('A short text.\n\nSecond line', 'other')).toBe('A short text. Second line');
  });
});
