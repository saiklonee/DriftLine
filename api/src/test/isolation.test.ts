import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { auditLog, invites, workspaceMembers, workspaces } from '../db/schema.js';
import {
  NotAMemberError,
  withMyWorkspaces,
  withNewWorkspace,
  withWorkspace,
} from '../db/withWorkspace.js';
import { appPool, rawSql } from './raw-sql.js';

// The most important test file: workspace A must never reach workspace B.
//
// Sara is only in workspace A. Lee is only in workspace B. Mia is in both.
// Every workspace table has rows for both workspaces, so "sees only A" really
// means that B's rows exist and were hidden.

const A = randomUUID();
const B = randomUUID();

// The project and tasks that createWorkspace makes, by workspace id.
type Work = {
  project: string;
  first: string;
  second: string;
  message: string;
  document: string;
  role: string;
  folder: string;
};
const work: Record<string, Work> = {};

// The error code Postgres uses both for a missing GRANT and a broken policy.
const REFUSED = '42501';
// The code for a link whose target does not exist (a foreign key).
const NO_SUCH_TARGET = '23503';

async function createWorkspace(workspaceId: string, name: string, ownerId: string) {
  const owner = { userId: ownerId, workspaceId };
  await rawSql(owner, 'INSERT INTO workspaces (id, name, slug, created_by) VALUES ($1, $2, $2, $3)', [
    workspaceId,
    name,
    ownerId,
  ]);
  await rawSql(
    owner,
    `INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, 'owner')`,
    [workspaceId, ownerId],
  );
  await rawSql(
    owner,
    `INSERT INTO invites (workspace_id, email, role, token_hash, invited_by, expires_at)
     VALUES ($1, 'new@test.invalid', 'member', $2, $3, now() + interval '7 days')`,
    [workspaceId, `hash-${name}`, ownerId],
  );
  await rawSql(
    owner,
    `INSERT INTO audit_log (workspace_id, actor_user_id, action, entity_type, entity_id)
     VALUES ($1::uuid, $2, 'workspace.created', 'workspace', $1::uuid)`,
    [workspaceId, ownerId],
  );
  work[workspaceId] = await createWork(workspaceId, ownerId);
}

/** A project with two tasks. The second waits for the first, and has a comment. */
async function createWork(workspaceId: string, ownerId: string): Promise<Work> {
  const owner = { userId: ownerId, workspaceId };
  const [project, first, second] = [randomUUID(), randomUUID(), randomUUID()];
  await rawSql(
    owner,
    `INSERT INTO projects (id, workspace_id, name, slug, created_by) VALUES ($1, $2, 'Launch', 'launch', $3)`,
    [project, workspaceId, ownerId],
  );
  await rawSql(
    owner,
    `INSERT INTO tasks (id, workspace_id, project_id, number, title, assignee_id, position, created_by)
     VALUES ($1, $3, $4, 1, 'First', $5, 1, $5), ($2, $3, $4, 2, 'Second', $5, 2, $5)`,
    [first, second, workspaceId, project, ownerId],
  );
  await rawSql(
    owner,
    `INSERT INTO task_dependencies (workspace_id, project_id, task_id, depends_on_id, created_by)
     VALUES ($1, $2, $3, $4, $5)`,
    [workspaceId, project, second, first, ownerId],
  );
  await rawSql(
    owner,
    `INSERT INTO comments (workspace_id, task_id, author_id, body) VALUES ($1, $2, $3, 'Hello')`,
    [workspaceId, second, ownerId],
  );
  const message = randomUUID();
  await rawSql(
    owner,
    `INSERT INTO messages (id, workspace_id, project_id, author_id, body)
     VALUES ($4, $1, $2, $3, 'Hello @Mia')`,
    [workspaceId, project, ownerId, message],
  );
  await rawSql(
    owner,
    `INSERT INTO message_mentions (workspace_id, message_id, user_id, name) VALUES ($1, $2, 'mia', 'Mia')`,
    [workspaceId, message],
  );
  const role = randomUUID();
  await rawSql(
    owner,
    `INSERT INTO custom_roles (id, workspace_id, name, powers) VALUES ($1, $2, 'Lead', '{audit.read}')`,
    [role, workspaceId],
  );
  await rawSql(
    owner,
    `INSERT INTO suggestions (workspace_id, project_id, kind, task_id, message_id, source, proposal, created_by)
     VALUES ($1, $2, 'delay', $3, $4, 'Hello', '{"expectedOn":"2030-01-01"}', $5)`,
    [workspaceId, project, first, message, ownerId],
  );
  // The triggers put the tasks, the message and these two into search_items.
  const document = randomUUID();
  await rawSql(
    owner,
    `INSERT INTO documents (id, workspace_id, project_id, kind, title, body, created_by, updated_by)
     VALUES ($1, $2, $3, 'meeting', 'Kickoff', 'We start on Monday.', $4, $4)`,
    [document, workspaceId, project, ownerId],
  );
  await rawSql(
    owner,
    `INSERT INTO decisions (workspace_id, project_id, document_id, text, quote, created_by)
     VALUES ($1, $2, $3, 'Start on Monday', 'We start on Monday.', $4)`,
    [workspaceId, project, document, ownerId],
  );
  const folder = randomUUID();
  await rawSql(
    owner,
    `INSERT INTO doc_folders (id, workspace_id, project_id, name, created_by) VALUES ($1, $2, $3, 'Design', $4)`,
    [folder, workspaceId, project, ownerId],
  );
  const file = randomUUID();
  await rawSql(
    owner,
    `INSERT INTO documents (id, workspace_id, project_id, kind, title, body, folder_id, created_by, updated_by)
     VALUES ($1, $2, $3, 'file', 'Plan.pdf', '', $4, $5, $5)`,
    [file, workspaceId, project, folder, ownerId],
  );
  await rawSql(
    owner,
    `INSERT INTO document_files (document_id, workspace_id, project_id, name, content_type, size, data)
     VALUES ($1, $2, $3, 'Plan.pdf', 'application/pdf', 4, '\\x25504446')`,
    [file, workspaceId, project],
  );
  await rawSql(owner, `INSERT INTO ai_usage (workspace_id, day, calls) VALUES ($1, now(), 1)`, [
    workspaceId,
  ]);
  await rawSql(
    owner,
    `INSERT INTO github_connections (workspace_id, project_id, created_by) VALUES ($1, $2, $3)`,
    [workspaceId, project, ownerId],
  );
  await rawSql(
    owner,
    `INSERT INTO task_pull_requests
       (workspace_id, project_id, task_id, repository, number, title, url, state, author, changed_at)
     VALUES ($1, $2, $3, 'acme/shop', 5, 'Fix', 'https://github.com/acme/shop/pull/5', 'open', 'x', now())`,
    [workspaceId, project, first],
  );
  await rawSql(
    owner,
    `INSERT INTO calendar_feeds (workspace_id, user_id, token_hash) VALUES ($1, $2, $3)`,
    [workspaceId, ownerId, `calendar-${workspaceId}`],
  );
  return { project, first, second, message, document, role, folder };
}

beforeAll(async () => {
  await rawSql(
    {},
    `INSERT INTO "user" (id, name, email) VALUES
     ('sara', 'Sara', 'sara@test.invalid'),
     ('lee', 'Lee', 'lee@test.invalid'),
     ('mia', 'Mia', 'mia@test.invalid'),
     ('tom', 'Tom', 'tom@test.invalid')`,
  );
  await createWorkspace(A, 'a', 'sara');
  await createWorkspace(B, 'b', 'lee');
  const addMia = `INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, 'mia', 'member')`;
  await rawSql({ userId: 'sara', workspaceId: A }, addMia, [A]);
  await rawSql({ userId: 'lee', workspaceId: B }, addMia, [B]);
});

afterAll(() => appPool.end());

// Read from the database, not typed by hand, so a new table is tested as well.
const { rows: tables } = await appPool.query<{
  name: string;
  hasWorkspaceId: boolean;
  enabled: boolean;
  forced: boolean;
}>(`
  SELECT c.relname AS name,
         c.relrowsecurity AS enabled,
         c.relforcerowsecurity AS forced,
         EXISTS (
           SELECT FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attname = 'workspace_id'
         ) AS "hasWorkspaceId"
  FROM pg_class c
  WHERE c.relkind IN ('r', 'p') AND c.relnamespace = 'public'::regnamespace
  ORDER BY c.relname
`);

// workspaces is protected too, but there the workspace's own id is the key.
const protectedTables = tables
  .filter((table) => table.hasWorkspaceId || table.name === 'workspaces')
  .map((table) => ({ ...table, key: table.hasWorkspaceId ? 'workspace_id' : 'id' }));

describe('the setup itself', () => {
  it('runs in the test database, as a login that cannot skip row-level security', async () => {
    const { rows } = await appPool.query(`
      SELECT current_database() AS database, rolname, rolsuper, rolbypassrls
      FROM pg_roles WHERE rolname = current_user
    `);
    expect(rows).toEqual([
      { database: 'driftline_test', rolname: 'driftline_app', rolsuper: false, rolbypassrls: false },
    ]);
  });

  it('has only the login tables without a workspace', () => {
    // If this fails, you added a table. Give it a workspace_id and policies.
    const unprotected = tables.filter((table) => !protectedTables.some((p) => p.name === table.name));
    expect(unprotected.map((table) => table.name)).toEqual([
      'account',
      'oauth_access_token',
      'oauth_client',
      'oauth_client_assertion',
      'oauth_client_resource',
      'oauth_consent',
      'oauth_refresh_token',
      'oauth_resource',
      'rate_limit',
      'session',
      'user',
      'verification',
    ]);
  });
});

describe.each(protectedTables)('raw SQL on $name', ({ name, key, enabled, forced }) => {
  it('has row-level security enabled and forced', () => {
    expect({ enabled, forced }).toEqual({ enabled: true, forced: true });
  });

  it('shows each workspace only its own rows, even without a WHERE', async () => {
    const query = `SELECT DISTINCT ${key} AS workspace FROM ${name}`;
    expect((await rawSql({ userId: 'sara', workspaceId: A }, query)).rows).toEqual([{ workspace: A }]);
    expect((await rawSql({ userId: 'lee', workspaceId: B }, query)).rows).toEqual([{ workspace: B }]);
  });

  it("hides B's rows from A when asked for them directly", async () => {
    const query = `SELECT * FROM ${name} WHERE ${key} = $1`;
    expect((await rawSql({ userId: 'sara', workspaceId: A }, query, [B])).rows).toEqual([]);
  });

  it('hides your own rows in B while you work in A', async () => {
    const query = `SELECT DISTINCT ${key} AS workspace FROM ${name}`;
    expect((await rawSql({ userId: 'mia', workspaceId: A }, query)).rows).toEqual([{ workspace: A }]);
  });

  it('shows nothing when the user and workspace are not set', async () => {
    expect((await rawSql({}, `SELECT * FROM ${name}`)).rows).toEqual([]);
    // And on a brand new connection, where the settings have never existed.
    const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await client.connect();
    const { rows } = await client.query(`SELECT * FROM ${name}`);
    await client.end();
    expect(rows).toEqual([]);
  });
});

describe('raw SQL writes from A into B', () => {
  const sara = { userId: 'sara', workspaceId: A };

  it.each([
    ['rename the workspace', `UPDATE workspaces SET name = 'hacked' WHERE id = $1`],
    ['change a role', `UPDATE workspace_members SET role = 'owner' WHERE workspace_id = $1`],
    ['remove a member', `DELETE FROM workspace_members WHERE workspace_id = $1`],
    ['revoke an invite', `UPDATE invites SET revoked_at = now() WHERE workspace_id = $1`],
    ['delete a project', `UPDATE projects SET deleted_at = now() WHERE workspace_id = $1`],
    ['finish a task', `UPDATE tasks SET status = 'done' WHERE workspace_id = $1`],
    ['remove a dependency', `DELETE FROM task_dependencies WHERE workspace_id = $1`],
    ['give a role more power', `UPDATE custom_roles SET powers = '{}' WHERE workspace_id = $1`],
    ['delete a role', `DELETE FROM custom_roles WHERE workspace_id = $1`],
    ['refuse a suggestion', `UPDATE suggestions SET status = 'refused' WHERE workspace_id = $1`],
    ['use up the AI', `UPDATE ai_usage SET calls = 99 WHERE workspace_id = $1`],
    ['change a document', `UPDATE documents SET body = 'hacked' WHERE workspace_id = $1`],
    ['take a decision away', `UPDATE decisions SET deleted_at = now() WHERE workspace_id = $1`],
    ['rename a folder', `UPDATE doc_folders SET name = 'hacked' WHERE workspace_id = $1`],
    ['delete a folder', `DELETE FROM doc_folders WHERE workspace_id = $1`],
    ['move a document', `UPDATE documents SET folder_id = NULL WHERE workspace_id = $1`],
    ['delete a file', `DELETE FROM document_files WHERE workspace_id = $1`],
    ['change the search', `UPDATE search_items SET text = 'hacked' WHERE workspace_id = $1`],
    ['hide something from the search', `DELETE FROM search_items WHERE workspace_id = $1`],
    ['disconnect GitHub', `DELETE FROM github_connections WHERE workspace_id = $1`],
    ['merge a pull request', `UPDATE task_pull_requests SET state = 'merged' WHERE workspace_id = $1`],
    ['replace a calendar link', `UPDATE calendar_feeds SET token_hash = 'x' WHERE workspace_id = $1`],
    ['remove a calendar link', `DELETE FROM calendar_feeds WHERE workspace_id = $1`],
    ['edit a comment', `UPDATE comments SET body = 'hacked' WHERE workspace_id = $1`],
  ])('cannot %s: no row is found', async (_name, query) => {
    expect((await rawSql(sara, query, [B])).rowCount).toBe(0);
  });

  it.each([
    [
      'create a workspace under another id',
      `INSERT INTO workspaces (id, name, slug, created_by) VALUES (gen_random_uuid(), 'x', $1, 'sara')`,
    ],
    [
      'add themselves as a member',
      `INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, 'sara', 'owner')`,
    ],
    [
      'create an invite',
      `INSERT INTO invites (workspace_id, email, role, token_hash, invited_by, expires_at)
       VALUES ($1, 'x@test.invalid', 'admin', 'hash-x', 'sara', now())`,
    ],
    [
      'write an audit row',
      `INSERT INTO audit_log (workspace_id, actor_user_id, action, entity_type, entity_id)
       VALUES ($1, 'sara', 'x', 'x', 'x')`,
    ],
    [
      'create a project',
      `INSERT INTO projects (workspace_id, name, slug, created_by) VALUES ($1, 'x', 'x', 'sara')`,
    ],
    [
      'create a task',
      `INSERT INTO tasks (workspace_id, project_id, number, title, position, created_by)
       SELECT $1, project_id, 9, 'x', 9, 'sara' FROM tasks LIMIT 1`,
    ],
    [
      'add a dependency',
      `INSERT INTO task_dependencies (workspace_id, project_id, task_id, depends_on_id, created_by)
       SELECT $1, project_id, depends_on_id, task_id, 'sara' FROM task_dependencies LIMIT 1`,
    ],
    [
      'write a comment',
      `INSERT INTO comments (workspace_id, task_id, author_id, body)
       SELECT $1, task_id, 'sara', 'x' FROM comments LIMIT 1`,
    ],
    [
      'write in the chat',
      `INSERT INTO messages (id, workspace_id, project_id, author_id, body)
       SELECT gen_random_uuid(), $1, project_id, 'sara', 'x' FROM messages LIMIT 1`,
    ],
    [
      'mention someone',
      `INSERT INTO message_mentions (workspace_id, message_id, user_id, name)
       SELECT $1, id, 'sara', 'Sara' FROM messages LIMIT 1`,
    ],
    [
      'make a role',
      `INSERT INTO custom_roles (workspace_id, name, powers) VALUES ($1, 'x', '{}')`,
    ],
    [
      'suggest something',
      `INSERT INTO suggestions (workspace_id, project_id, kind, source, proposal, created_by)
       SELECT $1, project_id, 'plan', 'x', '{}', 'sara' FROM messages LIMIT 1`,
    ],
    [
      'count a question to the AI',
      `INSERT INTO ai_usage (workspace_id, day, calls) VALUES ($1, '2030-01-01', 1)`,
    ],
    [
      'write a document',
      `INSERT INTO documents (workspace_id, project_id, kind, title, body, created_by, updated_by)
       SELECT $1, project_id, 'doc', 'x', 'x', 'sara', 'sara' FROM documents LIMIT 1`,
    ],
    [
      'make a folder',
      `INSERT INTO doc_folders (workspace_id, project_id, name, created_by)
       SELECT $1, project_id, 'x', 'sara' FROM documents LIMIT 1`,
    ],
    [
      'add a file',
      `INSERT INTO document_files (document_id, workspace_id, project_id, name, content_type, size, data)
       SELECT id, $1, project_id, 'x', 'x', 1, '\\x00' FROM documents LIMIT 1`,
    ],
    [
      'decide something',
      `INSERT INTO decisions (workspace_id, project_id, document_id, text, quote, created_by)
       SELECT $1, project_id, id, 'x', 'x', 'sara' FROM documents LIMIT 1`,
    ],
    [
      'put something into the search',
      `INSERT INTO search_items (workspace_id, project_id, kind, item_id, part, text)
       SELECT $1, project_id, 'task', gen_random_uuid(), 0, 'x' FROM documents LIMIT 1`,
    ],
    [
      'connect GitHub',
      `INSERT INTO github_connections (workspace_id, project_id, created_by)
       SELECT $1, project_id, 'sara' FROM documents LIMIT 1`,
    ],
    [
      'link a pull request',
      `INSERT INTO task_pull_requests
         (workspace_id, project_id, task_id, repository, number, title, url, state, author, changed_at)
       SELECT $1, project_id, task_id, 'a/b', 9, 'x', 'https://x', 'open', 'x', now()
       FROM task_pull_requests LIMIT 1`,
    ],
    [
      'make a calendar link',
      `INSERT INTO calendar_feeds (workspace_id, user_id, token_hash) VALUES ($1, 'sara', 'x')`,
    ],
    ['move an invite there', `UPDATE invites SET workspace_id = $1`],
    ['move a project there', `UPDATE projects SET workspace_id = $1`],
    [
      'move a membership there',
      `UPDATE workspace_members SET workspace_id = $1 WHERE user_id = 'sara'`,
    ],
  ])('cannot %s: Postgres refuses', async (_name, query) => {
    await expect(rawSql(sara, query, [B])).rejects.toMatchObject({ code: REFUSED });
  });
});

// Row-level security does not help here. Postgres skips it when it checks a foreign
// key, so B's rows count as existing. Only the workspace_id inside each link stops
// these. Every query writes a row of A, which row-level security allows.
describe('links from A to something in B', () => {
  const sara = { userId: 'sara', workspaceId: A };
  const a = () => work[A]!;
  const b = () => work[B]!;
  const refused = (constraint: string) => ({ code: NO_SUCH_TARGET, constraint });

  it("cannot put a task in B's project", async () => {
    const query = `INSERT INTO tasks (workspace_id, project_id, number, title, position, created_by)
                   VALUES ($1, $2, 9, 'x', 9, 'sara')`;
    await expect(rawSql(sara, query, [A, b().project])).rejects.toMatchObject(
      refused('tasks_project_fk'),
    );
  });

  it('cannot assign a task to someone who is only in B', async () => {
    const query = `UPDATE tasks SET assignee_id = 'lee' WHERE id = $1`;
    await expect(rawSql(sara, query, [a().first])).rejects.toMatchObject(
      refused('tasks_assignee_fk'),
    );
  });

  it.each(['workspace_members', 'invites'])("cannot use B's role in %s", async (table) => {
    const query = `UPDATE ${table} SET role = 'member', custom_role_id = $1`;
    await expect(rawSql(sara, query, [b().role])).rejects.toMatchObject(
      refused(`${table}_custom_role_fk`),
    );
  });

  it("cannot comment on B's task", async () => {
    const query = `INSERT INTO comments (workspace_id, task_id, author_id, body)
                   VALUES ($1, $2, 'sara', 'x')`;
    await expect(rawSql(sara, query, [A, b().first])).rejects.toMatchObject(
      refused('comments_task_fk'),
    );
  });

  it("cannot write in the chat of B's project", async () => {
    const query = `INSERT INTO messages (id, workspace_id, project_id, author_id, body)
                   VALUES (gen_random_uuid(), $1, $2, 'sara', 'x')`;
    await expect(rawSql(sara, query, [A, b().project])).rejects.toMatchObject(
      refused('messages_project_fk'),
    );
  });

  it("cannot mention someone in B's message", async () => {
    const query = `INSERT INTO message_mentions (workspace_id, message_id, user_id, name)
                   VALUES ($1, $2, 'sara', 'Sara')`;
    await expect(rawSql(sara, query, [A, b().message])).rejects.toMatchObject(
      refused('message_mentions_message_fk'),
    );
  });

  it("cannot suggest something for B's project, task or message", async () => {
    const query = `INSERT INTO suggestions
                     (workspace_id, project_id, kind, task_id, message_id, source, proposal, created_by)
                   VALUES ($1, $2, 'blocker', $3, $4, 'x', '{}', 'sara')`;
    const suggest = (project: string, task: string, message: string) =>
      rawSql(sara, query, [A, project, task, message]);
    // The first wrong link that Postgres looks at is the one in the error.
    await expect(suggest(b().project, b().first, a().message)).rejects.toMatchObject({
      code: NO_SUCH_TARGET,
    });
    await expect(suggest(a().project, b().first, a().message)).rejects.toMatchObject(
      refused('suggestions_task_fk'),
    );
    await expect(suggest(a().project, a().first, b().message)).rejects.toMatchObject(
      refused('suggestions_message_fk'),
    );
  });

  it("cannot write a document in B's project", async () => {
    const query = `INSERT INTO documents
                     (workspace_id, project_id, kind, title, body, created_by, updated_by)
                   VALUES ($1, $2, 'doc', 'x', 'x', 'sara', 'sara')`;
    await expect(rawSql(sara, query, [A, b().project])).rejects.toMatchObject(
      refused('documents_project_fk'),
    );
  });

  it("cannot put a document into B's folder", async () => {
    const query = `UPDATE documents SET folder_id = $1 WHERE id = $2`;
    await expect(rawSql(sara, query, [b().folder, a().document])).rejects.toMatchObject(
      refused('documents_folder_fk'),
    );
  });

  it("cannot attach a file to B's document", async () => {
    const query = `INSERT INTO document_files (document_id, workspace_id, project_id, name, content_type, size, data)
                   VALUES ($1, $2, $3, 'x', 'x', 1, '\\x00')`;
    await expect(rawSql(sara, query, [b().document, A, a().project])).rejects.toMatchObject(
      refused('document_files_document_fk'),
    );
  });

  it("cannot decide something in B's document", async () => {
    const query = `INSERT INTO decisions
                     (workspace_id, project_id, document_id, text, quote, created_by)
                   VALUES ($1, $2, $3, 'x', 'x', 'sara')`;
    await expect(rawSql(sara, query, [A, a().project, b().document])).rejects.toMatchObject(
      refused('decisions_document_fk'),
    );
  });

  it("cannot suggest something from B's document", async () => {
    const query = `INSERT INTO suggestions
                     (workspace_id, project_id, kind, document_id, source, proposal, created_by)
                   VALUES ($1, $2, 'meeting', $3, 'x', '{}', 'sara')`;
    await expect(rawSql(sara, query, [A, a().project, b().document])).rejects.toMatchObject(
      refused('suggestions_document_fk'),
    );
  });

  it("cannot connect GitHub to B's project", async () => {
    const query = `INSERT INTO github_connections (workspace_id, project_id, created_by)
                   VALUES ($1, $2, 'sara')`;
    await expect(rawSql(sara, query, [A, b().project])).rejects.toMatchObject(
      refused('github_connections_project_fk'),
    );
  });

  it("cannot link a pull request to B's task", async () => {
    const query = `INSERT INTO task_pull_requests
                     (workspace_id, project_id, task_id, repository, number, title, url, state, author, changed_at)
                   VALUES ($1, $2, $3, 'a/b', 9, 'x', 'https://x', 'open', 'x', now())`;
    await expect(rawSql(sara, query, [A, a().project, b().first])).rejects.toMatchObject(
      refused('task_pull_requests_task_fk'),
    );
  });

  it('cannot make a calendar link for someone who is only in B', async () => {
    const query = `INSERT INTO calendar_feeds (workspace_id, user_id, token_hash)
                   VALUES ($1, 'lee', 'x')`;
    await expect(rawSql(sara, query, [A])).rejects.toMatchObject(
      refused('calendar_feeds_member_fk'),
    );
  });

  it("cannot say that something happened in B's project", async () => {
    const query = `INSERT INTO audit_log
                     (workspace_id, project_id, actor_user_id, action, entity_type, entity_id)
                   VALUES ($1, $2, 'sara', 'x', 'x', 'x')`;
    await expect(rawSql(sara, query, [A, b().project])).rejects.toMatchObject(
      refused('audit_log_project_fk'),
    );
  });

  const addLink = `INSERT INTO task_dependencies (workspace_id, project_id, task_id, depends_on_id, created_by)
                   VALUES ($1, $2, $3, $4, 'sara')`;

  it("cannot wait for B's task", async () => {
    const values = [A, a().project, a().first, b().first];
    await expect(rawSql(sara, addLink, values)).rejects.toMatchObject(
      refused('task_dependencies_depends_on_fk'),
    );
  });

  it("cannot make B's task wait", async () => {
    const values = [A, a().project, b().first, a().first];
    await expect(rawSql(sara, addLink, values)).rejects.toMatchObject(
      refused('task_dependencies_task_fk'),
    );
  });

  it('gives the same error for a link that B already has, so nothing is revealed', async () => {
    const values = [A, b().project, b().second, b().first];
    await expect(rawSql(sara, addLink, values)).rejects.toMatchObject({ code: NO_SUCH_TARGET });
  });

  it('cannot link tasks of two projects, even in the same workspace', async () => {
    const other = randomUUID();
    const task = randomUUID();
    await rawSql(
      sara,
      `INSERT INTO projects (id, workspace_id, name, slug, created_by) VALUES ($1, $2, 'Other', 'other', 'sara')`,
      [other, A],
    );
    await rawSql(
      sara,
      `INSERT INTO tasks (id, workspace_id, project_id, number, title, position, created_by)
       VALUES ($1, $2, $3, 1, 'x', 1, 'sara')`,
      [task, A, other],
    );
    const values = [A, a().project, a().first, task];
    await expect(rawSql(sara, addLink, values)).rejects.toMatchObject(
      refused('task_dependencies_depends_on_fk'),
    );
  });
});

describe('rules the database keeps for work', () => {
  const sara = { userId: 'sara', workspaceId: A };

  it.each([
    ['what was proposed', `UPDATE suggestions SET proposal = '{}'`],
    ['where it came from', `UPDATE suggestions SET source = 'x'`],
    ['anything by deleting it', `DELETE FROM suggestions`],
  ])('refuses to change a suggestion: %s', async (_name, query) => {
    await expect(rawSql(sara, query)).rejects.toMatchObject({ code: REFUSED });
  });

  it('keeps one suggestion for the same message, task and kind', async () => {
    const query = `INSERT INTO suggestions
                     (workspace_id, project_id, kind, task_id, message_id, source, proposal, created_by)
                   SELECT workspace_id, project_id, kind, task_id, message_id, source, proposal, created_by
                   FROM suggestions`;
    await expect(rawSql(sara, query)).rejects.toMatchObject({
      constraint: 'suggestions_message_task_kind_key',
    });
  });

  it('refuses a delay without a task and a message', async () => {
    const query = `INSERT INTO suggestions (workspace_id, project_id, kind, source, proposal, created_by)
                   VALUES ($1, $2, 'delay', 'x', '{}', 'sara')`;
    await expect(rawSql(sara, query, [A, work[A]!.project])).rejects.toMatchObject({
      constraint: 'suggestions_has_its_source',
    });
  });

  it.each([
    ['a meeting without its transcript', 'meeting', null],
    ['a plan with a transcript', 'plan', 'document'],
  ])('refuses %s', async (_name, kind, document) => {
    const query = `INSERT INTO suggestions
                     (workspace_id, project_id, kind, document_id, source, proposal, created_by)
                   VALUES ($1, $2, $3, $4, 'x', '{}', 'sara')`;
    const values = [A, work[A]!.project, kind, document && work[A]!.document];
    await expect(rawSql(sara, query, values)).rejects.toMatchObject({
      constraint: 'suggestions_has_its_source',
    });
  });

  it.each([
    ['its words', `UPDATE decisions SET text = 'x'`],
    ['its proof', `UPDATE decisions SET quote = 'x'`],
  ])('never changes a decision: %s', async (_name, query) => {
    await expect(rawSql(sara, query)).rejects.toMatchObject({ code: REFUSED });
  });

  it('refuses a custom role for an owner', async () => {
    const query = `UPDATE workspace_members SET custom_role_id = $1 WHERE user_id = 'sara'`;
    await expect(rawSql(sara, query, [work[A]!.role])).rejects.toMatchObject({
      constraint: 'workspace_members_custom_role_is_member',
    });
  });

  it('refuses a due date before the start date', async () => {
    const query = `UPDATE tasks SET start_on = '2030-01-02', due_on = '2030-01-01'`;
    await expect(rawSql(sara, query)).rejects.toMatchObject({ constraint: 'tasks_due_after_start' });
  });

  it('refuses a task that waits for itself', async () => {
    const query = `INSERT INTO task_dependencies (workspace_id, project_id, task_id, depends_on_id, created_by)
                   VALUES ($1, $2, $3, $3, 'sara')`;
    const values = [A, work[A]!.project, work[A]!.first];
    await expect(rawSql(sara, query, values)).rejects.toMatchObject({
      constraint: 'task_dependencies_not_itself',
    });
  });

  it('refuses the same task number twice in one project', async () => {
    const query = `UPDATE tasks SET number = 1 WHERE id = $1`;
    await expect(rawSql(sara, query, [work[A]!.second])).rejects.toMatchObject({
      constraint: 'tasks_project_number_key',
    });
  });

  it('refuses to remove a member who still has tasks', async () => {
    const query = `DELETE FROM workspace_members WHERE user_id = 'sara'`;
    await expect(rawSql(sara, query)).rejects.toMatchObject({ constraint: 'tasks_assignee_fk' });
  });

  it.each([
    'projects',
    'tasks',
    'comments',
    'messages',
    'message_mentions',
    'documents',
    'decisions',
  ])('never deletes rows from %s', async (table) => {
    await expect(rawSql(sara, `DELETE FROM ${table}`)).rejects.toMatchObject({ code: REFUSED });
  });

  it('never changes the bytes of a file, only deletes them', async () => {
    const query = `UPDATE document_files SET data = '\\x00', size = 1`;
    await expect(rawSql(sara, query)).rejects.toMatchObject({ code: REFUSED });
  });

  it('never changes the words of a message', async () => {
    const query = `UPDATE messages SET body = 'I never said this'`;
    await expect(rawSql(sara, query)).rejects.toMatchObject({ code: REFUSED });
  });

  it('never changes a dependency, only adds or removes one', async () => {
    const query = `UPDATE task_dependencies SET created_at = now()`;
    await expect(rawSql(sara, query)).rejects.toMatchObject({ code: REFUSED });
  });
});

describe('the audit log', () => {
  const sara = { userId: 'sara', workspaceId: A };

  it.each([
    ['changed', `UPDATE audit_log SET action = 'x'`],
    ['deleted', 'DELETE FROM audit_log'],
    ['emptied', 'TRUNCATE audit_log'],
  ])('cannot be %s, even in your own workspace', async (_name, query) => {
    await expect(rawSql(sara, query)).rejects.toMatchObject({ code: REFUSED });
  });

  it("cannot be written in someone else's name", async () => {
    const query = `INSERT INTO audit_log (workspace_id, actor_user_id, action, entity_type, entity_id)
                   VALUES ($1, 'mia', 'x', 'x', 'x')`;
    await expect(rawSql(sara, query, [A])).rejects.toMatchObject({ code: REFUSED });
  });
});

describe('the "my workspaces" list, before a workspace is chosen', () => {
  it.each([
    ['sara', ['a']],
    ['lee', ['b']],
    ['mia', ['a', 'b']],
    ['someone-else', []],
  ])('%s sees exactly %j', async (userId, expected) => {
    const { rows } = await rawSql({ userId }, 'SELECT name FROM workspaces ORDER BY name');
    expect(rows.map((row) => row.name)).toEqual(expected);
  });

  it('shows your own memberships but not your teammates', async () => {
    const { rows } = await rawSql({ userId: 'mia' }, 'SELECT DISTINCT user_id FROM workspace_members');
    expect(rows).toEqual([{ user_id: 'mia' }]);
  });

  it('shows the roles you have, and no others', async () => {
    const { role } = work[A]!;
    const giveMia = `UPDATE workspace_members SET custom_role_id = $1 WHERE user_id = 'mia'`;
    await rawSql({ userId: 'sara', workspaceId: A }, giveMia, [role]);
    const read = 'SELECT id FROM custom_roles';
    expect((await rawSql({ userId: 'mia' }, read)).rows).toEqual([{ id: role }]);
    expect((await rawSql({ userId: 'sara' }, read)).rows).toEqual([]);
    await rawSql({ userId: 'sara', workspaceId: A }, giveMia, [null]);
  });

  it('is read-only', async () => {
    const update = await rawSql({ userId: 'mia' }, `UPDATE workspace_members SET role = 'owner'`);
    expect(update.rowCount).toBe(0);
  });
});

describe('withWorkspace', () => {
  it('gives a member the rows of that workspace only', async () => {
    const found = await withWorkspace('sara', A, async (tx) => ({
      workspaces: (await tx.select().from(workspaces)).map((row) => row.id),
      invites: (await tx.select().from(invites)).map((row) => row.workspaceId),
    }));
    expect(found).toEqual({ workspaces: [A], invites: [A] });
  });

  it.each([
    ['a workspace they are not in', 'sara', () => B],
    ['a workspace that does not exist', 'sara', () => randomUUID()],
    ['no user', '', () => A],
  ])('refuses %s, before running any work', async (_name, userId, workspaceId) => {
    const work = vi.fn();
    await expect(withWorkspace(userId, workspaceId(), work)).rejects.toThrow(NotAMemberError);
    expect(work).not.toHaveBeenCalled();
  });

  it('refuses an empty workspace id, which would otherwise mean "my workspaces"', async () => {
    const work = vi.fn();
    await expect(withWorkspace('sara', '', work)).rejects.toThrow();
    expect(work).not.toHaveBeenCalled();
  });

  it('gives the work the role of the person asking', async () => {
    expect(await withWorkspace('sara', A, async (_tx, access) => access)).toEqual({
      role: 'owner',
      customRole: null,
    });
    expect(await withWorkspace('mia', A, async (_tx, access) => access.role)).toBe('member');
  });

  it('refuses a deleted workspace, even for its owner', async () => {
    const deleted = randomUUID();
    await createWorkspace(deleted, 'deleted', 'tom');
    const tom = { userId: 'tom', workspaceId: deleted };
    await expect(withWorkspace('tom', deleted, async () => 'ok')).resolves.toBe('ok');

    await rawSql(tom, 'UPDATE workspaces SET deleted_at = now()');
    const work = vi.fn();
    await expect(withWorkspace('tom', deleted, work)).rejects.toThrow(NotAMemberError);
    expect(work).not.toHaveBeenCalled();
  });

  it('undoes every change when one step fails', async () => {
    const attempt = withWorkspace('sara', A, async (tx) => {
      await tx.update(workspaces).set({ name: 'half done' }).where(eq(workspaces.id, A));
      throw new Error('the next step failed');
    });
    await expect(attempt).rejects.toThrow('the next step failed');
    const [row] = await withWorkspace('sara', A, (tx) => tx.select().from(workspaces));
    expect(row?.name).toBe('a');
  });

  it('undoes the change when its audit row is refused', async () => {
    const attempt = withWorkspace('sara', A, async (tx) => {
      await tx.update(workspaces).set({ name: 'not audited' }).where(eq(workspaces.id, A));
      await tx.insert(auditLog).values({
        workspaceId: A,
        actorUserId: 'mia',
        action: 'workspace.renamed',
        entityType: 'workspace',
        entityId: A,
      });
    });
    await expect(attempt).rejects.toMatchObject({ cause: { code: REFUSED } });
    const [row] = await withWorkspace('sara', A, (tx) => tx.select().from(workspaces));
    expect(row?.name).toBe('a');
  });

  it('leaves no user or workspace behind on the pooled connection', async () => {
    // Watch the queries to get hold of the connection that withWorkspace borrows.
    const query = vi.spyOn(pg.Client.prototype, 'query');
    await withWorkspace('sara', A, async () => {});
    const client = query.mock.contexts[0] as pg.Client;
    query.mockRestore();

    const { rows } = await client.query(
      'SELECT current_user_id() AS "user", current_workspace_id() AS workspace',
    );
    expect(rows).toEqual([{ user: null, workspace: null }]);
  });

  it('keeps 100 mixed requests apart while they share pooled connections', async () => {
    const connections = new Set<unknown>();
    const requests = Array.from({ length: 100 }, async (_, i) => {
      const [userId, workspaceId] = i % 2 === 0 ? ['sara', A] : ['lee', B];
      const seen = await withWorkspace(userId, workspaceId, async (tx) => {
        const { rows } = await tx.execute(sql`SELECT pg_backend_pid() AS pid`);
        connections.add(rows[0]?.pid);
        return tx.selectDistinct({ id: workspaceMembers.workspaceId }).from(workspaceMembers);
      });
      expect(seen).toEqual([{ id: workspaceId }]);
    });
    await Promise.all(requests);
    // Fewer connections than requests, so they really were reused.
    expect(connections.size).toBeLessThan(100);
  });
});

describe('withMyWorkspaces', () => {
  it('shows only your own memberships', async () => {
    const rows = await withMyWorkspaces('mia', (tx) => tx.select().from(workspaceMembers));
    expect(rows.map((row) => row.userId)).toEqual(['mia', 'mia']);
    expect(new Set(rows.map((row) => row.workspaceId))).toEqual(new Set([A, B]));
  });

  it('cannot change anything', async () => {
    const changed = await withMyWorkspaces('sara', (tx) =>
      tx.update(workspaces).set({ name: 'hacked' }).returning(),
    );
    expect(changed).toEqual([]);
  });
});

describe('withNewWorkspace', () => {
  it('sees nothing of the workspaces you already have', async () => {
    const seen = await withNewWorkspace('sara', (tx) => tx.select().from(workspaces));
    expect(seen).toEqual([]);
  });

  it('cannot write into an existing workspace', async () => {
    const attempt = withNewWorkspace('sara', (tx) =>
      tx.insert(workspaceMembers).values({ workspaceId: B, userId: 'sara', role: 'owner' }),
    );
    await expect(attempt).rejects.toMatchObject({ cause: { code: REFUSED } });
  });
});

describe('an invite link, held by someone who is not a member', () => {
  const hash = (name: string) => `${name}-${A}`;
  const DAY = 24 * 60 * 60 * 1000;

  async function addInvite(name: string, dates: { accepted?: Date; revoked?: Date; expires?: Date }) {
    await rawSql(
      { userId: 'sara', workspaceId: A },
      `INSERT INTO invites (workspace_id, email, role, token_hash, invited_by, expires_at, accepted_at, revoked_at)
       VALUES ($1, 'new@test.invalid', 'member', $2, 'sara', $3, $4, $5)`,
      [A, hash(name), dates.expires ?? new Date(Date.now() + DAY), dates.accepted, dates.revoked],
    );
  }

  beforeAll(async () => {
    await addInvite('open', {});
    await addInvite('used', { accepted: new Date() });
    await addInvite('cancelled', { revoked: new Date() });
    await addInvite('expired', { expires: new Date(Date.now() - 1000) });
  });

  it('shows that one invite and its workspace, and nothing else', async () => {
    const holder = { inviteHash: hash('open') };
    const seen = await rawSql(holder, 'SELECT token_hash FROM invites');
    expect(seen.rows).toEqual([{ token_hash: hash('open') }]);
    expect((await rawSql(holder, 'SELECT id FROM workspaces')).rows).toEqual([{ id: A }]);
    expect((await rawSql(holder, 'SELECT * FROM workspace_members')).rows).toEqual([]);
    expect((await rawSql(holder, 'SELECT * FROM audit_log')).rows).toEqual([]);
    // This invite gives no custom role.
    expect((await rawSql(holder, 'SELECT * FROM custom_roles')).rows).toEqual([]);
  });

  it.each(['used', 'cancelled', 'expired', 'unknown'])('shows nothing for a link that is %s', async (name) => {
    const holder = { inviteHash: hash(name) };
    expect((await rawSql(holder, 'SELECT * FROM invites')).rows).toEqual([]);
    expect((await rawSql(holder, 'SELECT * FROM workspaces')).rows).toEqual([]);
  });

  it('cannot change the invite', async () => {
    const holder = { inviteHash: hash('open') };
    expect((await rawSql(holder, `UPDATE invites SET role = 'admin'`)).rowCount).toBe(0);
  });

  it('shows nothing extra while you work inside another workspace', async () => {
    const lee = { userId: 'lee', workspaceId: B, inviteHash: hash('open') };
    const { rows } = await rawSql(lee, 'SELECT DISTINCT workspace_id FROM invites');
    expect(rows).toEqual([{ workspace_id: B }]);
    expect((await rawSql(lee, 'SELECT id FROM workspaces')).rows).toEqual([{ id: B }]);
  });
});

describe('a call from GitHub or from a calendar app, which knows no workspace', () => {
  const calendarHash = `calendar-${A}`;
  let connectionId: string;
  beforeAll(async () => {
    const { rows } = await rawSql({ workspaceId: A }, 'SELECT id FROM github_connections');
    connectionId = rows[0].id;
  });
  const others = () => protectedTables.map((table) => table.name);

  it('sees its own row, and nothing else in the whole database', async () => {
    for (const table of others()) {
      const byConnection = await rawSql({ connectionId }, `SELECT * FROM ${table}`);
      expect([table, byConnection.rowCount]).toEqual([table, table === 'github_connections' ? 1 : 0]);
      const byCalendar = await rawSql({ calendarHash }, `SELECT * FROM ${table}`);
      expect([table, byCalendar.rowCount]).toEqual([table, table === 'calendar_feeds' ? 1 : 0]);
    }
  });

  it('cannot change that row', async () => {
    const update = `UPDATE github_connections SET repository = 'x'`;
    expect((await rawSql({ connectionId }, update)).rowCount).toBe(0);
    expect((await rawSql({ connectionId }, 'DELETE FROM github_connections')).rowCount).toBe(0);
    expect((await rawSql({ calendarHash }, 'DELETE FROM calendar_feeds')).rowCount).toBe(0);
  });

  it('shows nothing extra while someone works in another workspace', async () => {
    const lee = { userId: 'lee', workspaceId: B, connectionId, calendarHash };
    for (const table of ['github_connections', 'calendar_feeds']) {
      const { rows } = await rawSql(lee, `SELECT workspace_id FROM ${table}`);
      expect(rows).toEqual([{ workspace_id: B }]);
    }
  });

  it('gives a calendar no longer life than the membership', async () => {
    const mia = { userId: 'mia', workspaceId: A };
    const add = `INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, 'tom', 'member')`;
    await rawSql(mia, add, [A]);
    const link = `INSERT INTO calendar_feeds (workspace_id, user_id, token_hash) VALUES ($1, 'tom', 'toms')`;
    await rawSql(mia, link, [A]);
    await rawSql(mia, `DELETE FROM workspace_members WHERE user_id = 'tom'`);
    expect((await rawSql({ calendarHash: 'toms' }, 'SELECT * FROM calendar_feeds')).rows).toEqual([]);
  });
});
