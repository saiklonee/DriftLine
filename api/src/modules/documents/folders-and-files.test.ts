import { randomBytes } from 'node:crypto';
import type { DocumentInList, Folder, Workspace } from '@driftline/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  addMember,
  closeAll,
  create,
  createProject,
  randomAddress,
  send,
  sendRaw,
  signUp,
  type Method,
  type Person,
} from '../../test/http.js';
import { rawSql } from '../../test/raw-sql.js';

let mia: Person; // the owner
let leo: Person; // a member
let tom: Person; // not in the workspace

beforeAll(async () => {
  [mia, leo, tom] = await Promise.all([signUp('Mia'), signUp('Leo'), signUp('Tom')]);
});
afterAll(closeAll);

const PDF = Buffer.from('%PDF-1.4\n% a tiny test file\n');

async function setUp() {
  const workspace: Workspace = await create(mia, 'Files');
  await addMember(workspace, mia, leo, 'member');
  const { project } = await createProject(workspace, mia);
  const call = (person: Person, method: Method, path: string, input?: object) =>
    send(method, `/api/workspaces/${workspace.id}${path}`, person.cookie, input);
  const inProject = `/projects/${project.id}`;

  return {
    workspace,
    project,
    call,
    async folder(name: string, person = leo): Promise<Folder> {
      const response = await call(person, 'POST', `${inProject}/folders`, { name });
      expect(response.statusCode, response.body).toBe(201);
      return response.json();
    },
    folders: async (): Promise<Folder[]> => (await call(leo, 'GET', `${inProject}/folders`)).json(),
    documents: async (): Promise<DocumentInList[]> =>
      (await call(leo, 'GET', `${inProject}/documents`)).json(),
    async write(folderId: string | null = null) {
      const document = { kind: 'doc', title: 'Rules', body: 'Only blue buttons.', folderId };
      const response = await call(leo, 'POST', `${inProject}/documents`, document);
      expect(response.statusCode, response.body).toBe(201);
      return response.json().id as string;
    },
    upload(data: Buffer, { name = 'Plan.pdf', type = 'application/pdf', person = leo, query = '' } = {}) {
      return sendRaw(
        'POST',
        `/api/workspaces/${workspace.id}${inProject}/files${query}`,
        {
          cookie: person.cookie,
          origin: 'http://localhost:5173',
          'x-forwarded-for': randomAddress(),
          'content-type': type,
          'x-file-name': encodeURIComponent(name),
        },
        data,
      );
    },
    download: (id: string, person = leo, query = '') =>
      call(person, 'GET', `/files/${id}${query}`),
    actions: async () => {
      const here = { userId: mia.id, workspaceId: workspace.id };
      const { rows } = await rawSql(here, 'SELECT action FROM audit_log ORDER BY seq');
      return rows.map(({ action }) => action);
    },
  };
}

describe('folders', () => {
  it('are made, renamed and listed by name', async () => {
    const { folder, folders, call } = await setUp();
    const design = await folder('Design');
    await folder('Contracts');
    expect((await call(leo, 'PATCH', `/folders/${design.id}`, { name: 'Design files' })).statusCode).toBe(204);
    expect(await folders()).toEqual([
      { id: expect.any(String), name: 'Contracts' },
      { id: design.id, name: 'Design files' },
    ]);
  });

  it('refuses two folders with the same name, also with other capitals', async () => {
    const { folder, call, project } = await setUp();
    const design = await folder('Design');
    const same = await call(leo, 'POST', `/projects/${project.id}/folders`, { name: 'design' });
    expect(same.statusCode).toBe(409);
    // Its own name with other capitals is fine.
    expect((await call(leo, 'PATCH', `/folders/${design.id}`, { name: 'DESIGN' })).statusCode).toBe(204);
  });

  it('keeps its documents when it is deleted: they move to the top', async () => {
    const { folder, write, documents, call, actions } = await setUp();
    const design = await folder('Design');
    const id = await write(design.id);
    expect((await documents())[0]).toMatchObject({ id, folderId: design.id });
    expect((await call(leo, 'DELETE', `/folders/${design.id}`)).statusCode).toBe(204);
    expect((await documents())[0]).toMatchObject({ id, folderId: null });
    expect(await actions()).toEqual(
      expect.arrayContaining(['folder.created', 'document.created', 'folder.deleted']),
    );
  });

  it('moves a document in and out, but only into a folder of its own project', async () => {
    const { folder, write, documents, call, workspace } = await setUp();
    const design = await folder('Design');
    const id = await write();
    expect((await call(leo, 'PUT', `/documents/${id}/folder`, { folderId: design.id })).statusCode).toBe(204);
    expect((await documents())[0]?.folderId).toBe(design.id);
    expect((await call(leo, 'PUT', `/documents/${id}/folder`, { folderId: null })).statusCode).toBe(204);
    expect((await documents())[0]?.folderId).toBeNull();

    const { project: other } = await createProject(workspace, mia, 'Other');
    const there = await call(leo, 'POST', `/projects/${other.id}/folders`, { name: 'Elsewhere' });
    const moved = await call(leo, 'PUT', `/documents/${id}/folder`, { folderId: there.json().id });
    expect(moved.statusCode).toBe(400);
  });

  it('cannot be seen or changed from outside the workspace', async () => {
    const { folder, call, project } = await setUp();
    const design = await folder('Design');
    expect((await call(tom, 'GET', `/projects/${project.id}/folders`)).statusCode).toBe(404);
    expect((await call(tom, 'PATCH', `/folders/${design.id}`, { name: 'Mine' })).statusCode).toBe(404);
    expect((await call(tom, 'DELETE', `/folders/${design.id}`)).statusCode).toBe(404);
  });
});

describe('files', () => {
  it('are kept with their name, type and size, in a folder if wanted', async () => {
    const { folder, upload, documents } = await setUp();
    const design = await folder('Design');
    const response = await upload(PDF, { name: 'Brand guide (v2).pdf', query: `?folderId=${design.id}` });
    expect(response.statusCode, response.body).toBe(201);
    expect(await documents()).toMatchObject([
      {
        id: response.json().id,
        kind: 'file',
        title: 'Brand guide (v2).pdf',
        folderId: design.id,
        file: { name: 'Brand guide (v2).pdf', contentType: 'application/pdf', size: PDF.length },
      },
    ]);
  });

  it('give back the same bytes, and only PDFs and pictures open in the browser', async () => {
    const { upload, download } = await setUp();
    const pdf = (await upload(PDF)).json().id;
    const shown = await download(pdf);
    expect(shown.statusCode).toBe(200);
    expect(shown.rawPayload.equals(PDF)).toBe(true);
    expect(shown.headers).toMatchObject({
      'content-type': 'application/pdf',
      'content-disposition': "inline; filename*=UTF-8''Plan.pdf",
      'x-content-type-options': 'nosniff',
    });
    expect((await download(pdf, leo, '?download')).headers['content-disposition']).toMatch(
      /^attachment/,
    );

    // A web page could run code on our site, so it is only ever downloaded.
    const page = Buffer.from('<script>alert(1)</script>');
    const html = (await upload(page, { name: 'page.html', type: 'text/html' })).json().id;
    expect((await download(html)).headers).toMatchObject({
      'content-type': 'application/octet-stream',
      'content-disposition': "attachment; filename*=UTF-8''page.html",
    });
  });

  it('refuses files that are empty or larger than 4 MB', async () => {
    const { upload } = await setUp();
    expect((await upload(Buffer.alloc(0))).statusCode).toBe(400);
    expect((await upload(randomBytes(4 * 1024 * 1024 + 1))).statusCode).toBe(413);
    expect((await upload(randomBytes(4 * 1024 * 1024))).statusCode).toBe(201);
  });

  it('cannot be read or added from outside the workspace', async () => {
    const { upload, download } = await setUp();
    const id = (await upload(PDF)).json().id;
    expect((await download(id, tom)).statusCode).toBe(404);
    expect((await upload(PDF, { person: tom })).statusCode).toBe(404);
  });

  it('can be renamed, but get no text', async () => {
    const { upload, call } = await setUp();
    const id = (await upload(PDF)).json().id;
    const rename = { title: 'Final plan.pdf', body: '', version: 1 };
    expect((await call(leo, 'PUT', `/documents/${id}`, rename)).statusCode).toBe(204);
    const text = { title: 'Final plan.pdf', body: 'Hello', version: 2 };
    expect((await call(leo, 'PUT', `/documents/${id}`, text)).statusCode).toBe(400);
  });

  it('take their bytes with them when they are deleted', async () => {
    const { upload, call, download, workspace } = await setUp();
    const id = (await upload(PDF)).json().id;
    expect((await call(leo, 'DELETE', `/documents/${id}`)).statusCode).toBe(204);
    expect((await download(id)).statusCode).toBe(404);
    const here = { userId: mia.id, workspaceId: workspace.id };
    const { rows } = await rawSql(here, 'SELECT FROM document_files WHERE document_id = $1', [id]);
    expect(rows).toHaveLength(0);
  });
});
