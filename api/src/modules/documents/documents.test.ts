import type { Document, SuggestionList, Task, Workspace } from '@driftline/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { answerWith, breakAi, forgetQuestions, questions } from '../../test/fake-ai.js';
import {
  addMember,
  closeAll,
  create,
  createProject,
  send,
  signUp,
  type Method,
  type Person,
} from '../../test/http.js';
import { rawSql } from '../../test/raw-sql.js';

let mia: Person; // the owner
let leo: Person; // a member
let ben: Person; // another member

beforeAll(async () => {
  [mia, leo, ben] = await Promise.all([signUp('Mia'), signUp('Leo'), signUp('Ben')]);
});
beforeEach(forgetQuestions);
afterAll(closeAll);

const body = 'Mia: We launch in May.\nLeo: I will book the venue by Friday.';
const found = {
  decisions: [{ text: 'The launch is in May', quote: 'We launch in May' }],
  tasks: [{ title: 'Book the venue', quote: 'I will book the venue', owner: 2, due: '2030-01-11' }],
};

async function setUp() {
  const workspace: Workspace = await create(mia, 'Docs');
  await addMember(workspace, mia, leo, 'member');
  await addMember(workspace, mia, ben, 'member');
  const { project } = await createProject(workspace, mia);
  const call = (person: Person, method: Method, path: string, input?: object) =>
    send(method, `/api/workspaces/${workspace.id}${path}`, person.cookie, input);
  await call(mia, 'PUT', '/ai', { isEnabled: true });
  const list = `/projects/${project.id}/documents`;

  return {
    call,
    list,
    async write(person = leo, input = {}): Promise<string> {
      const document = { kind: 'meeting', title: 'Kickoff', body, ...input };
      const response = await call(person, 'POST', list, document);
      expect(response.statusCode).toBe(201);
      return response.json().id;
    },
    read: async (id: string): Promise<Document> =>
      (await call(leo, 'GET', `/documents/${id}`)).json(),
    readMeeting: (id: string, person = leo) =>
      call(person, 'POST', `/documents/${id}/read-meeting`, { heldOn: '2030-01-07' }),
    suggestions: async (): Promise<SuggestionList> => (await call(leo, 'GET', '/suggestions')).json(),
    tasks: async (): Promise<Task[]> =>
      (await call(leo, 'GET', `/projects/${project.id}/tasks`)).json(),
    actions: async () => {
      const here = { userId: mia.id, workspaceId: workspace.id };
      const { rows } = await rawSql(here, 'SELECT action, after FROM audit_log ORDER BY seq');
      return rows as { action: string; after: Record<string, unknown> }[];
    },
  };
}

describe('documents', () => {
  it('can be written, listed, read and changed by every member', async () => {
    const { call, list, write, read } = await setUp();
    const id = await write(leo, { kind: 'doc', title: ' Plan ', body: '# Hello' });
    expect(await read(id)).toMatchObject({ title: 'Plan', body: '# Hello', version: 1, updatedByName: 'Leo' });

    const change = { title: 'Our plan', body: 'New', version: 1 };
    expect((await call(ben, 'PUT', `/documents/${id}`, change)).statusCode).toBe(204);
    expect(await read(id)).toMatchObject({ title: 'Our plan', body: 'New', version: 2, updatedByName: 'Ben' });
    expect((await call(leo, 'GET', list)).json()).toMatchObject([
      { id, kind: 'doc', title: 'Our plan', preview: 'New', decisionCount: 0, updatedByName: 'Ben' },
    ]);
  });

  it('never overwrites what someone else saved in the meantime', async () => {
    const { call, write, read } = await setUp();
    const id = await write();
    const save = (person: Person, text: string) =>
      call(person, 'PUT', `/documents/${id}`, { title: 'Kickoff', body: text, version: 1 });
    // Both started from version 1, and save at the same time.
    const answers = await Promise.all([save(leo, 'From Leo'), save(ben, 'From Ben')]);
    expect(answers.map((answer) => answer.statusCode).sort()).toEqual([204, 409]);
    const winner = answers[0].statusCode === 204 ? 'From Leo' : 'From Ben';
    expect(await read(id)).toMatchObject({ body: winner, version: 2 });
  });

  it('can be deleted by the author and by a moderator, but not by others', async () => {
    const { call, write } = await setUp();
    const [one, other] = [await write(), await write()];
    expect((await call(ben, 'DELETE', `/documents/${one}`)).statusCode).toBe(403);
    expect((await call(leo, 'DELETE', `/documents/${one}`)).statusCode).toBe(204);
    expect((await call(mia, 'DELETE', `/documents/${other}`)).statusCode).toBe(204);
    expect((await call(leo, 'GET', `/documents/${one}`)).statusCode).toBe(404);
  });

  it('keep the text out of the audit log', async () => {
    const { call, write, actions } = await setUp();
    const id = await write(leo, { body: 'a secret text' });
    await call(leo, 'PUT', `/documents/${id}`, { title: 'New', body: 'another secret', version: 1 });
    await call(leo, 'DELETE', `/documents/${id}`);
    const history = await actions();
    expect(history.slice(-3).map(({ action }) => action)).toEqual([
      'document.created',
      'document.changed',
      'document.deleted',
    ]);
    expect(JSON.stringify(history)).not.toContain('secret');
  });
});

describe('a meeting', () => {
  it('becomes a suggestion first, and decisions and tasks only after the approval', async () => {
    const { call, write, read, readMeeting, suggestions, tasks, actions } = await setUp();
    const id = await write();
    answerWith(found);
    const { suggestionId } = (await readMeeting(id)).json();
    expect(await tasks()).toEqual([]);
    expect((await read(id)).decisions).toEqual([]);
    const [pending] = (await suggestions()).pending;
    expect(pending).toMatchObject({ id: suggestionId, kind: 'meeting', documentId: id, source: 'Kickoff' });

    // A person corrects both before approving.
    const meeting = structuredClone(pending!.meeting!);
    meeting.decisions[0]!.text = 'We launch in May 2030';
    meeting.tasks[0]!.title = 'Reserve the venue';
    const url = `/suggestions/${suggestionId}/approve`;
    expect((await call(leo, 'POST', url, { kind: 'meeting', meeting })).statusCode).toBe(204);

    expect((await read(id)).decisions).toMatchObject([
      { text: 'We launch in May 2030', quote: 'We launch in May' },
    ]);
    expect(await tasks()).toMatchObject([
      {
        title: 'Reserve the venue',
        assigneeId: leo.id,
        dueOn: '2030-01-11',
        description: '“I will book the venue”\nFrom the meeting “Kickoff”',
      },
    ]);
    // Everything that came from the AI can be followed back to the suggestion.
    const history = (await actions()).slice(-3);
    expect(history.map(({ action }) => action)).toEqual([
      'suggestion.approved',
      'decision.made',
      'task.created',
    ]);
    expect(history[1]!.after).toMatchObject({ documentId: id, suggestionId });
    expect(history[2]!.after).toMatchObject({ suggestionId });
  });

  it('refuses a proof that the AI never gave, and an empty approval', async () => {
    const { call, write, readMeeting, tasks } = await setUp();
    answerWith(found);
    const { suggestionId } = (await readMeeting(await write())).json();
    const approve = (meeting: object) =>
      call(leo, 'POST', `/suggestions/${suggestionId}/approve`, { kind: 'meeting', meeting });
    const fake = { text: 'Leo gets a car', quote: 'Mia: Leo gets a car' };
    expect((await approve({ decisions: [fake], tasks: [] })).statusCode).toBe(400);
    expect((await approve({ decisions: [], tasks: [] })).statusCode).toBe(400);
    expect(await tasks()).toEqual([]);
  });

  it('needs the same rights as assigning by hand', async () => {
    const { call, write, readMeeting, suggestions, tasks, read } = await setUp();
    const id = await write();
    answerWith(found); // Leo gets the task.
    const { suggestionId } = (await readMeeting(id)).json();
    const { meeting } = (await suggestions()).pending[0]!;
    const url = `/suggestions/${suggestionId}/approve`;
    expect((await call(ben, 'POST', url, { kind: 'meeting', meeting })).statusCode).toBe(403);
    // Not a half: the decision is not saved either.
    expect(await tasks()).toEqual([]);
    expect((await read(id)).decisions).toEqual([]);
  });

  it('is replaced when it is read again, and gone with its document', async () => {
    const { call, write, readMeeting, suggestions } = await setUp();
    const id = await write();
    answerWith(found);
    await readMeeting(id);
    const { suggestionId } = (await readMeeting(id, mia)).json();
    expect((await suggestions()).pending.map((item) => item.id)).toEqual([suggestionId]);
    await call(leo, 'DELETE', `/documents/${id}`);
    const { pending, decided } = await suggestions();
    expect(pending).toEqual([]);
    // And its words do not live on in the list.
    expect(decided[0]).toMatchObject({ status: 'withdrawn', source: null, meeting: null });
  });

  it('is not read when the AI is off, when it is too long, or when it is a normal document', async () => {
    const { call, write, readMeeting } = await setUp();
    answerWith(found);
    const long = await write(leo, { body: 'x'.repeat(15_001) });
    expect((await readMeeting(long)).statusCode).toBe(400);
    expect((await readMeeting(await write(leo, { kind: 'doc' }))).statusCode).toBe(400);
    expect((await readMeeting(await write(leo, { body: ' ' }))).statusCode).toBe(400);
    const id = await write();
    await call(mia, 'PUT', '/ai', { isEnabled: false });
    expect((await readMeeting(id)).statusCode).toBe(409);
    expect(questions()).toEqual([]);
  });

  it('says so when nothing was found, or when the AI is down', async () => {
    const { write, readMeeting, suggestions } = await setUp();
    const id = await write();
    answerWith({ decisions: [{ text: 'Made up', quote: 'Nobody said this' }], tasks: [] });
    expect((await readMeeting(id)).statusCode).toBe(422);
    breakAi();
    expect((await readMeeting(id)).statusCode).toBe(503);
    expect((await suggestions()).pending).toEqual([]);
  });
});

describe('a decision', () => {
  it('can be taken away by the person who approved it or a moderator, not by others', async () => {
    const { call, write, readMeeting, suggestions, read } = await setUp();
    const id = await write();
    answerWith(found);
    const { suggestionId } = (await readMeeting(id)).json();
    const { meeting } = (await suggestions()).pending[0]!;
    await call(leo, 'POST', `/suggestions/${suggestionId}/approve`, { kind: 'meeting', meeting });
    const [decision] = (await read(id)).decisions;
    expect((await call(ben, 'DELETE', `/decisions/${decision!.id}`)).statusCode).toBe(403);
    expect((await call(leo, 'DELETE', `/decisions/${decision!.id}`)).statusCode).toBe(204);
    expect((await read(id)).decisions).toEqual([]);
    expect((await call(leo, 'DELETE', `/decisions/${decision!.id}`)).statusCode).toBe(404);
  });
});
