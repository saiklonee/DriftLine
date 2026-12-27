-- Proves the database rules by trying to break them as the limited app login.
-- Run it with `npm run db:prove`. The first broken rule stops it with an error.
-- Everything happens in one transaction that is undone at the end, so it leaves
-- no rows behind. This is a short check; api/src/test/isolation.test.ts tests more.
--
-- How to read it:
--   set_config(name, value, true)  sets a value for this transaction only
--   ASSERT condition, message      stops with the message if it is false
--   BEGIN ... EXCEPTION WHEN x     passes only if Postgres refuses with error x

BEGIN;

DO $$
BEGIN
  ASSERT current_user = 'driftline_app', 'run this as driftline_app, not ' || current_user;
  ASSERT (SELECT NOT rolsuper AND NOT rolbypassrls FROM pg_roles WHERE rolname = current_user),
    'this login can skip row-level security';
  RAISE NOTICE 'PASS  connected as driftline_app, which cannot skip row-level security';
END $$;

-- Setup: Sara owns workspace A. Lee owns workspace B, where Sara is a member.
-- Tom is in neither. ----------------------------------------------------------

INSERT INTO "user" (id, name, email) VALUES
  ('proof-sara', 'Sara', 'sara@proof.invalid'),
  ('proof-lee', 'Lee', 'lee@proof.invalid'),
  ('proof-tom', 'Tom', 'tom@proof.invalid');

SELECT set_config('app.user_id', 'proof-lee', true),
       set_config('app.workspace_id', 'bbbbbbbb-0000-4000-8000-000000000000', true);
INSERT INTO workspaces (id, name, slug, created_by)
  VALUES (current_workspace_id(), 'Workspace B', 'proof-b', 'proof-lee');
INSERT INTO workspace_members (workspace_id, user_id, role)
  VALUES (current_workspace_id(), 'proof-lee', 'owner'),
         (current_workspace_id(), 'proof-sara', 'member');
INSERT INTO invites (workspace_id, email, role, token_hash, invited_by, expires_at)
  VALUES (current_workspace_id(), 'new@proof.invalid', 'member', 'proof-b', 'proof-lee', now() + interval '7 days');
INSERT INTO audit_log (workspace_id, actor_user_id, action, entity_type, entity_id)
  VALUES (current_workspace_id(), 'proof-lee', 'workspace.created', 'workspace', current_workspace_id());
INSERT INTO projects (id, workspace_id, name, slug, created_by)
  VALUES ('bbbbbbbb-0000-4000-8000-000000000001', current_workspace_id(), 'Project B', 'proof', 'proof-lee');
INSERT INTO tasks (id, workspace_id, project_id, number, title, assignee_id, position, created_by)
  VALUES ('bbbbbbbb-0000-4000-8000-000000000002', current_workspace_id(), 'bbbbbbbb-0000-4000-8000-000000000001', 1, 'Task B1', 'proof-lee', 1, 'proof-lee'),
         ('bbbbbbbb-0000-4000-8000-000000000003', current_workspace_id(), 'bbbbbbbb-0000-4000-8000-000000000001', 2, 'Task B2', NULL, 2, 'proof-lee');
INSERT INTO task_dependencies (workspace_id, project_id, task_id, depends_on_id, created_by)
  VALUES (current_workspace_id(), 'bbbbbbbb-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000003', 'bbbbbbbb-0000-4000-8000-000000000002', 'proof-lee');
INSERT INTO comments (workspace_id, task_id, author_id, body)
  VALUES (current_workspace_id(), 'bbbbbbbb-0000-4000-8000-000000000002', 'proof-lee', 'Comment B');
INSERT INTO messages (id, workspace_id, project_id, author_id, body)
  VALUES ('bbbbbbbb-0000-4000-8000-000000000004', current_workspace_id(), 'bbbbbbbb-0000-4000-8000-000000000001', 'proof-lee', 'Message B');
INSERT INTO message_mentions (workspace_id, message_id, user_id, name)
  VALUES (current_workspace_id(), 'bbbbbbbb-0000-4000-8000-000000000004', 'proof-lee', 'Mention B');
INSERT INTO custom_roles (id, workspace_id, name, powers)
  VALUES ('bbbbbbbb-0000-4000-8000-000000000005', current_workspace_id(), 'Role B', '{audit.read}');
INSERT INTO suggestions (workspace_id, project_id, kind, task_id, message_id, source, proposal, created_by)
  VALUES (current_workspace_id(), 'bbbbbbbb-0000-4000-8000-000000000001', 'delay', 'bbbbbbbb-0000-4000-8000-000000000002', 'bbbbbbbb-0000-4000-8000-000000000004', 'Suggestion B', '{"expectedOn":"2030-01-01"}', 'proof-lee');
INSERT INTO ai_usage (workspace_id, day, calls) VALUES (current_workspace_id(), '2030-01-01', 2);
INSERT INTO documents (id, workspace_id, project_id, kind, title, body, created_by, updated_by)
  VALUES ('bbbbbbbb-0000-4000-8000-000000000006', current_workspace_id(), 'bbbbbbbb-0000-4000-8000-000000000001', 'meeting', 'Document B', '', 'proof-lee', 'proof-lee');
INSERT INTO decisions (workspace_id, project_id, document_id, text, quote, created_by)
  VALUES (current_workspace_id(), 'bbbbbbbb-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000006', 'Decision B', 'x', 'proof-lee');
INSERT INTO doc_folders (id, workspace_id, project_id, name, created_by)
  VALUES ('bbbbbbbb-0000-4000-8000-000000000008', current_workspace_id(), 'bbbbbbbb-0000-4000-8000-000000000001', 'Folder B', 'proof-lee');
INSERT INTO documents (id, workspace_id, project_id, kind, title, body, folder_id, created_by, updated_by)
  VALUES ('bbbbbbbb-0000-4000-8000-000000000009', current_workspace_id(), 'bbbbbbbb-0000-4000-8000-000000000001', 'file', 'File B', '', 'bbbbbbbb-0000-4000-8000-000000000008', 'proof-lee', 'proof-lee');
INSERT INTO document_files (document_id, workspace_id, project_id, name, content_type, size, data)
  VALUES ('bbbbbbbb-0000-4000-8000-000000000009', current_workspace_id(), 'bbbbbbbb-0000-4000-8000-000000000001', 'File B', 'application/pdf', 1, '\x00');
INSERT INTO github_connections (id, workspace_id, project_id, repository, created_by)
  VALUES ('bbbbbbbb-0000-4000-8000-000000000007', current_workspace_id(), 'bbbbbbbb-0000-4000-8000-000000000001', 'proof/b', 'proof-lee');
INSERT INTO task_pull_requests (workspace_id, project_id, task_id, repository, number, title, url, state, author, changed_at)
  VALUES (current_workspace_id(), 'bbbbbbbb-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 'proof/b', 1, 'Pull request B', 'https://proof.invalid', 'open', 'x', now());
INSERT INTO calendar_feeds (workspace_id, user_id, token_hash)
  VALUES (current_workspace_id(), 'proof-lee', 'proof-calendar-b');

SELECT set_config('app.user_id', 'proof-sara', true),
       set_config('app.workspace_id', 'aaaaaaaa-0000-4000-8000-000000000000', true);
INSERT INTO workspaces (id, name, slug, created_by)
  VALUES (current_workspace_id(), 'Workspace A', 'proof-a', 'proof-sara');
INSERT INTO workspace_members (workspace_id, user_id, role)
  VALUES (current_workspace_id(), 'proof-sara', 'owner');
INSERT INTO invites (workspace_id, email, role, token_hash, invited_by, expires_at)
  VALUES (current_workspace_id(), 'new@proof.invalid', 'member', 'proof-a', 'proof-sara', now() + interval '7 days');
INSERT INTO audit_log (workspace_id, actor_user_id, action, entity_type, entity_id)
  VALUES (current_workspace_id(), 'proof-sara', 'workspace.created', 'workspace', current_workspace_id());
INSERT INTO projects (id, workspace_id, name, slug, created_by)
  VALUES ('aaaaaaaa-0000-4000-8000-000000000001', current_workspace_id(), 'Project A', 'proof', 'proof-sara');
INSERT INTO tasks (id, workspace_id, project_id, number, title, assignee_id, position, created_by)
  VALUES ('aaaaaaaa-0000-4000-8000-000000000002', current_workspace_id(), 'aaaaaaaa-0000-4000-8000-000000000001', 1, 'Task A1', 'proof-sara', 1, 'proof-sara'),
         ('aaaaaaaa-0000-4000-8000-000000000003', current_workspace_id(), 'aaaaaaaa-0000-4000-8000-000000000001', 2, 'Task A2', NULL, 2, 'proof-sara');
INSERT INTO task_dependencies (workspace_id, project_id, task_id, depends_on_id, created_by)
  VALUES (current_workspace_id(), 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000003', 'aaaaaaaa-0000-4000-8000-000000000002', 'proof-sara');
INSERT INTO comments (workspace_id, task_id, author_id, body)
  VALUES (current_workspace_id(), 'aaaaaaaa-0000-4000-8000-000000000002', 'proof-sara', 'Comment A');
INSERT INTO messages (id, workspace_id, project_id, author_id, body)
  VALUES ('aaaaaaaa-0000-4000-8000-000000000004', current_workspace_id(), 'aaaaaaaa-0000-4000-8000-000000000001', 'proof-sara', 'Message A');
INSERT INTO message_mentions (workspace_id, message_id, user_id, name)
  VALUES (current_workspace_id(), 'aaaaaaaa-0000-4000-8000-000000000004', 'proof-sara', 'Mention A');
INSERT INTO custom_roles (id, workspace_id, name, powers)
  VALUES ('aaaaaaaa-0000-4000-8000-000000000005', current_workspace_id(), 'Role A', '{audit.read}');
INSERT INTO suggestions (workspace_id, project_id, kind, task_id, message_id, source, proposal, created_by)
  VALUES (current_workspace_id(), 'aaaaaaaa-0000-4000-8000-000000000001', 'delay', 'aaaaaaaa-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000004', 'Suggestion A', '{"expectedOn":"2030-01-01"}', 'proof-sara');
INSERT INTO ai_usage (workspace_id, day, calls) VALUES (current_workspace_id(), '2030-01-01', 1);
INSERT INTO documents (id, workspace_id, project_id, kind, title, body, created_by, updated_by)
  VALUES ('aaaaaaaa-0000-4000-8000-000000000006', current_workspace_id(), 'aaaaaaaa-0000-4000-8000-000000000001', 'meeting', 'Document A', '', 'proof-sara', 'proof-sara');
INSERT INTO decisions (workspace_id, project_id, document_id, text, quote, created_by)
  VALUES (current_workspace_id(), 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000006', 'Decision A', 'x', 'proof-sara');
INSERT INTO doc_folders (id, workspace_id, project_id, name, created_by)
  VALUES ('aaaaaaaa-0000-4000-8000-000000000008', current_workspace_id(), 'aaaaaaaa-0000-4000-8000-000000000001', 'Folder A', 'proof-sara');
INSERT INTO documents (id, workspace_id, project_id, kind, title, body, folder_id, created_by, updated_by)
  VALUES ('aaaaaaaa-0000-4000-8000-000000000009', current_workspace_id(), 'aaaaaaaa-0000-4000-8000-000000000001', 'file', 'File A', '', 'aaaaaaaa-0000-4000-8000-000000000008', 'proof-sara', 'proof-sara');
INSERT INTO document_files (document_id, workspace_id, project_id, name, content_type, size, data)
  VALUES ('aaaaaaaa-0000-4000-8000-000000000009', current_workspace_id(), 'aaaaaaaa-0000-4000-8000-000000000001', 'File A', 'application/pdf', 1, '\x00');
INSERT INTO github_connections (id, workspace_id, project_id, repository, created_by)
  VALUES ('aaaaaaaa-0000-4000-8000-000000000007', current_workspace_id(), 'aaaaaaaa-0000-4000-8000-000000000001', 'proof/a', 'proof-sara');
INSERT INTO task_pull_requests (workspace_id, project_id, task_id, repository, number, title, url, state, author, changed_at)
  VALUES (current_workspace_id(), 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', 'proof/a', 1, 'Pull request A', 'https://proof.invalid', 'open', 'x', now());
INSERT INTO calendar_feeds (workspace_id, user_id, token_hash)
  VALUES (current_workspace_id(), 'proof-sara', 'proof-calendar-a');

-- search_items has no INSERT here: its triggers have filled it.

-- From here on we are Sara, inside workspace A ---------------------------------

-- Each query has no WHERE on purpose: only row-level security is filtering.
-- Only A's rows may appear, and none of B's. Sara is in B too,
-- so this also shows that her own row in B stays hidden while she works in A.
DO $$
BEGIN
  ASSERT (SELECT array_agg(name) FROM workspaces) = ARRAY['Workspace A'], 'workspaces leaked';
  ASSERT (SELECT array_agg(user_id) FROM workspace_members) = ARRAY['proof-sara'], 'workspace_members leaked';
  ASSERT (SELECT array_agg(token_hash) FROM invites) = ARRAY['proof-a'], 'invites leaked';
  ASSERT (SELECT array_agg(actor_user_id) FROM audit_log) = ARRAY['proof-sara'], 'audit_log leaked';
  ASSERT (SELECT array_agg(name) FROM projects) = ARRAY['Project A'], 'projects leaked';
  ASSERT (SELECT array_agg(title ORDER BY title) FROM tasks) = ARRAY['Task A1', 'Task A2'], 'tasks leaked';
  ASSERT (SELECT array_agg(created_by) FROM task_dependencies) = ARRAY['proof-sara'], 'task_dependencies leaked';
  ASSERT (SELECT array_agg(body) FROM comments) = ARRAY['Comment A'], 'comments leaked';
  ASSERT (SELECT array_agg(body) FROM messages) = ARRAY['Message A'], 'messages leaked';
  ASSERT (SELECT array_agg(name) FROM message_mentions) = ARRAY['Mention A'], 'message_mentions leaked';
  ASSERT (SELECT array_agg(name) FROM custom_roles) = ARRAY['Role A'], 'custom_roles leaked';
  ASSERT (SELECT array_agg(source) FROM suggestions) = ARRAY['Suggestion A'], 'suggestions leaked';
  ASSERT (SELECT array_agg(calls) FROM ai_usage) = ARRAY[1], 'ai_usage leaked';
  ASSERT (SELECT array_agg(title ORDER BY title) FROM documents) = ARRAY['Document A', 'File A'], 'documents leaked';
  ASSERT (SELECT array_agg(name) FROM doc_folders) = ARRAY['Folder A'], 'doc_folders leaked';
  ASSERT (SELECT array_agg(name) FROM document_files) = ARRAY['File A'], 'document_files leaked';
  ASSERT (SELECT array_agg(text) FROM decisions) = ARRAY['Decision A'], 'decisions leaked';
  ASSERT (SELECT array_agg(text ORDER BY text) FROM search_items)
    = ARRAY['Comment A', 'Decision A', 'Document A', 'File A', 'Message A', 'Task A1', 'Task A2'], 'search_items leaked';
  ASSERT (SELECT array_agg(repository) FROM github_connections) = ARRAY['proof/a'], 'github_connections leaked';
  ASSERT (SELECT array_agg(title) FROM task_pull_requests) = ARRAY['Pull request A'], 'task_pull_requests leaked';
  ASSERT (SELECT array_agg(token_hash) FROM calendar_feeds) = ARRAY['proof-calendar-a'], 'calendar_feeds leaked';
  RAISE NOTICE 'PASS  in workspace A, all 21 tables show A''s rows and hide B''s';
END $$;

DO $$
DECLARE
  changed int;
BEGIN
  UPDATE workspaces SET name = 'Hacked' WHERE slug = 'proof-b';
  GET DIAGNOSTICS changed = ROW_COUNT;
  ASSERT changed = 0, 'changed workspace B';
  UPDATE invites SET role = 'admin' WHERE token_hash = 'proof-b';
  GET DIAGNOSTICS changed = ROW_COUNT;
  ASSERT changed = 0, 'changed an invite of workspace B';
  DELETE FROM workspace_members WHERE user_id = 'proof-lee';
  GET DIAGNOSTICS changed = ROW_COUNT;
  ASSERT changed = 0, 'removed a member of workspace B';
  UPDATE projects SET name = 'Hacked' WHERE name = 'Project B';
  GET DIAGNOSTICS changed = ROW_COUNT;
  ASSERT changed = 0, 'changed a project of workspace B';
  UPDATE tasks SET status = 'done' WHERE title LIKE 'Task B%';
  GET DIAGNOSTICS changed = ROW_COUNT;
  ASSERT changed = 0, 'changed a task of workspace B';
  DELETE FROM task_dependencies WHERE created_by = 'proof-lee';
  GET DIAGNOSTICS changed = ROW_COUNT;
  ASSERT changed = 0, 'removed a dependency of workspace B';
  UPDATE comments SET body = 'Hacked' WHERE body = 'Comment B';
  GET DIAGNOSTICS changed = ROW_COUNT;
  ASSERT changed = 0, 'changed a comment of workspace B';
  UPDATE messages SET deleted_at = now() WHERE body = 'Message B';
  GET DIAGNOSTICS changed = ROW_COUNT;
  ASSERT changed = 0, 'deleted a message of workspace B';
  UPDATE custom_roles SET powers = '{}' WHERE name = 'Role B';
  GET DIAGNOSTICS changed = ROW_COUNT;
  ASSERT changed = 0, 'changed a role of workspace B';
  UPDATE suggestions SET status = 'approved' WHERE source = 'Suggestion B';
  GET DIAGNOSTICS changed = ROW_COUNT;
  ASSERT changed = 0, 'approved a suggestion of workspace B';
  UPDATE ai_usage SET calls = 99 WHERE calls = 2;
  GET DIAGNOSTICS changed = ROW_COUNT;
  ASSERT changed = 0, 'used up the AI of workspace B';
  UPDATE documents SET body = 'Hacked' WHERE title = 'Document B';
  GET DIAGNOSTICS changed = ROW_COUNT;
  ASSERT changed = 0, 'changed a document of workspace B';
  UPDATE decisions SET deleted_at = now() WHERE text = 'Decision B';
  GET DIAGNOSTICS changed = ROW_COUNT;
  ASSERT changed = 0, 'deleted a decision of workspace B';
  UPDATE doc_folders SET name = 'Hacked' WHERE name = 'Folder B';
  GET DIAGNOSTICS changed = ROW_COUNT;
  ASSERT changed = 0, 'renamed a folder of workspace B';
  UPDATE documents SET folder_id = NULL WHERE title = 'File B';
  GET DIAGNOSTICS changed = ROW_COUNT;
  ASSERT changed = 0, 'moved a document of workspace B';
  DELETE FROM document_files WHERE name = 'File B';
  GET DIAGNOSTICS changed = ROW_COUNT;
  ASSERT changed = 0, 'deleted a file of workspace B';
  DELETE FROM search_items WHERE text LIKE '% B%';
  GET DIAGNOSTICS changed = ROW_COUNT;
  ASSERT changed = 0, 'removed something of workspace B from the search';
  DELETE FROM github_connections WHERE repository = 'proof/b';
  GET DIAGNOSTICS changed = ROW_COUNT;
  ASSERT changed = 0, 'disconnected GitHub in workspace B';
  UPDATE task_pull_requests SET state = 'merged' WHERE repository = 'proof/b';
  GET DIAGNOSTICS changed = ROW_COUNT;
  ASSERT changed = 0, 'changed a pull request of workspace B';
  DELETE FROM calendar_feeds WHERE user_id = 'proof-lee';
  GET DIAGNOSTICS changed = ROW_COUNT;
  ASSERT changed = 0, 'removed a calendar link of workspace B';
  RAISE NOTICE 'PASS  updating or deleting B''s rows changes 0 rows';
END $$;

DO $$
BEGIN
  INSERT INTO workspace_members (workspace_id, user_id, role)
    VALUES ('bbbbbbbb-0000-4000-8000-000000000000', 'proof-tom', 'admin');
  RAISE EXCEPTION 'added a member to workspace B';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'PASS  adding a member to B is refused: %', SQLERRM;
END $$;

DO $$
BEGIN
  UPDATE invites SET workspace_id = 'bbbbbbbb-0000-4000-8000-000000000000';
  RAISE EXCEPTION 'moved an invite into workspace B';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'PASS  moving an invite into B is refused: %', SQLERRM;
END $$;

-- Links from A into B ----------------------------------------------------------
-- Row-level security does not check these: Postgres skips it for foreign keys.
-- They are refused because every link carries the workspace_id as well.

DO $$
BEGIN
  INSERT INTO tasks (workspace_id, project_id, number, title, position, created_by)
    VALUES (current_workspace_id(), 'bbbbbbbb-0000-4000-8000-000000000001', 9, 'x', 9, 'proof-sara');
  RAISE EXCEPTION 'put a task of A in a project of B';
EXCEPTION WHEN foreign_key_violation THEN
  RAISE NOTICE 'PASS  a task in B''s project is refused: %', SQLERRM;
END $$;

DO $$
BEGIN
  UPDATE tasks SET assignee_id = 'proof-lee';
  RAISE EXCEPTION 'assigned a task of A to someone who is only in B';
EXCEPTION WHEN foreign_key_violation THEN
  RAISE NOTICE 'PASS  assigning a task to someone outside A is refused: %', SQLERRM;
END $$;

DO $$
BEGIN
  UPDATE projects SET manager_id = 'proof-lee';
  RAISE EXCEPTION 'made someone who is only in B the manager of a project in A';
EXCEPTION WHEN foreign_key_violation THEN
  RAISE NOTICE 'PASS  a project manager from outside A is refused: %', SQLERRM;
END $$;

DO $$
BEGIN
  INSERT INTO workspace_members (workspace_id, user_id, role, custom_role_id)
    VALUES (current_workspace_id(), 'proof-tom', 'member', 'bbbbbbbb-0000-4000-8000-000000000005');
  RAISE EXCEPTION 'gave a member of A a role of B';
EXCEPTION WHEN foreign_key_violation THEN
  RAISE NOTICE 'PASS  a member of A with a role of B is refused: %', SQLERRM;
END $$;

DO $$
BEGIN
  INSERT INTO comments (workspace_id, task_id, author_id, body)
    VALUES (current_workspace_id(), 'bbbbbbbb-0000-4000-8000-000000000002', 'proof-sara', 'x');
  RAISE EXCEPTION 'commented on a task of B';
EXCEPTION WHEN foreign_key_violation THEN
  RAISE NOTICE 'PASS  a comment on B''s task is refused: %', SQLERRM;
END $$;

DO $$
BEGIN
  INSERT INTO task_dependencies (workspace_id, project_id, task_id, depends_on_id, created_by)
    VALUES (current_workspace_id(), 'aaaaaaaa-0000-4000-8000-000000000001',
            'aaaaaaaa-0000-4000-8000-000000000002', 'bbbbbbbb-0000-4000-8000-000000000002', 'proof-sara');
  RAISE EXCEPTION 'made a task of A wait for a task of B';
EXCEPTION WHEN foreign_key_violation THEN
  RAISE NOTICE 'PASS  waiting for B''s task is refused: %', SQLERRM;
END $$;

DO $$
BEGIN
  INSERT INTO messages (id, workspace_id, project_id, author_id, body)
    VALUES (gen_random_uuid(), current_workspace_id(), 'bbbbbbbb-0000-4000-8000-000000000001', 'proof-sara', 'x');
  RAISE EXCEPTION 'wrote in the chat of a project of B';
EXCEPTION WHEN foreign_key_violation THEN
  RAISE NOTICE 'PASS  a message in B''s project is refused: %', SQLERRM;
END $$;

DO $$
BEGIN
  INSERT INTO message_mentions (workspace_id, message_id, user_id, name)
    VALUES (current_workspace_id(), 'bbbbbbbb-0000-4000-8000-000000000004', 'proof-sara', 'x');
  RAISE EXCEPTION 'mentioned someone in a message of B';
EXCEPTION WHEN foreign_key_violation THEN
  RAISE NOTICE 'PASS  a mention in B''s message is refused: %', SQLERRM;
END $$;

DO $$
BEGIN
  UPDATE messages SET body = 'I never said this';
  RAISE EXCEPTION 'changed the words of a message';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'PASS  changing the words of a message is refused: %', SQLERRM;
END $$;

DO $$
BEGIN
  INSERT INTO suggestions (workspace_id, project_id, kind, task_id, message_id, source, proposal, created_by)
    VALUES (current_workspace_id(), 'aaaaaaaa-0000-4000-8000-000000000001', 'blocker', 'bbbbbbbb-0000-4000-8000-000000000002',
            'aaaaaaaa-0000-4000-8000-000000000004', 'x', '{}', 'proof-sara');
  RAISE EXCEPTION 'suggested something for a task of B';
EXCEPTION WHEN foreign_key_violation THEN
  RAISE NOTICE 'PASS  a suggestion about B''s task is refused: %', SQLERRM;
END $$;

DO $$
BEGIN
  UPDATE suggestions SET proposal = '{"expectedOn":"2031-01-01"}';
  RAISE EXCEPTION 'changed what the AI proposed';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'PASS  changing what the AI proposed is refused: %', SQLERRM;
END $$;

DO $$
BEGIN
  INSERT INTO decisions (workspace_id, project_id, document_id, text, quote, created_by)
    VALUES (current_workspace_id(), 'aaaaaaaa-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000006', 'x', 'x', 'proof-sara');
  RAISE EXCEPTION 'decided something in a document of B';
EXCEPTION WHEN foreign_key_violation THEN
  RAISE NOTICE 'PASS  a decision in B''s document is refused: %', SQLERRM;
END $$;

DO $$
BEGIN
  UPDATE documents SET folder_id = 'bbbbbbbb-0000-4000-8000-000000000008'
    WHERE id = 'aaaaaaaa-0000-4000-8000-000000000006';
  RAISE EXCEPTION 'put a document into a folder of B';
EXCEPTION WHEN foreign_key_violation THEN
  RAISE NOTICE 'PASS  a document in B''s folder is refused: %', SQLERRM;
END $$;

DO $$
BEGIN
  UPDATE document_files SET data = '\x01' WHERE name = 'File A';
  RAISE EXCEPTION 'changed the bytes of a file';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'PASS  changing the bytes of a file is refused: %', SQLERRM;
END $$;

DO $$
BEGIN
  UPDATE decisions SET text = 'We never decided this';
  RAISE EXCEPTION 'changed what was decided';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'PASS  changing what was decided is refused: %', SQLERRM;
END $$;

-- The audit log: Sara attacks her own workspace's history ----------------------

DO $$
BEGIN
  UPDATE audit_log SET action = 'nothing.happened';
  RAISE EXCEPTION 'changed an audit row';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'PASS  changing an audit row is refused: %', SQLERRM;
END $$;

DO $$
BEGIN
  DELETE FROM audit_log;
  RAISE EXCEPTION 'deleted an audit row';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'PASS  deleting an audit row is refused: %', SQLERRM;
END $$;

DO $$
BEGIN
  TRUNCATE audit_log;
  RAISE EXCEPTION 'emptied the audit log';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'PASS  emptying the audit log is refused: %', SQLERRM;
END $$;

DO $$
BEGIN
  INSERT INTO audit_log (workspace_id, actor_user_id, action, entity_type, entity_id)
    VALUES (current_workspace_id(), 'proof-lee', 'fake', 'workspace', 'fake');
  RAISE EXCEPTION 'wrote an audit row in someone else''s name';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'PASS  an audit row in Lee''s name is refused: %', SQLERRM;
END $$;

-- No workspace chosen ----------------------------------------------------------

SELECT set_config('app.workspace_id', '', true);
DO $$
BEGIN
  ASSERT (SELECT array_agg(name ORDER BY name) FROM workspaces) = ARRAY['Workspace A', 'Workspace B'],
    'Sara should see both of her workspaces';
  ASSERT (SELECT array_agg(user_id) FROM workspace_members) = ARRAY['proof-sara', 'proof-sara'],
    'Sara should see her own two memberships and nobody else''s';
  ASSERT (SELECT count(*) FROM invites) = 0, 'invites visible without a workspace';
  ASSERT (SELECT count(*) FROM audit_log) = 0, 'audit_log visible without a workspace';
  ASSERT (SELECT count(*) FROM projects) = 0, 'projects visible without a workspace';
  ASSERT (SELECT count(*) FROM tasks) = 0, 'tasks visible without a workspace';
  ASSERT (SELECT count(*) FROM task_dependencies) = 0, 'task_dependencies visible without a workspace';
  ASSERT (SELECT count(*) FROM comments) = 0, 'comments visible without a workspace';
  ASSERT (SELECT count(*) FROM messages) = 0, 'messages visible without a workspace';
  ASSERT (SELECT count(*) FROM message_mentions) = 0, 'message_mentions visible without a workspace';
  ASSERT (SELECT count(*) FROM custom_roles) = 0, 'a role that Sara does not have is visible';
  ASSERT (SELECT count(*) FROM suggestions) = 0, 'suggestions visible without a workspace';
  ASSERT (SELECT count(*) FROM ai_usage) = 0, 'ai_usage visible without a workspace';
  ASSERT (SELECT count(*) FROM documents) = 0, 'documents visible without a workspace';
  ASSERT (SELECT count(*) FROM doc_folders) = 0, 'folders visible without a workspace';
  ASSERT (SELECT count(*) FROM document_files) = 0, 'files visible without a workspace';
  ASSERT (SELECT count(*) FROM decisions) = 0, 'decisions visible without a workspace';
  ASSERT (SELECT count(*) FROM search_items) = 0, 'search_items visible without a workspace';
  ASSERT (SELECT count(*) FROM github_connections) = 0, 'github_connections visible without a workspace';
  ASSERT (SELECT count(*) FROM task_pull_requests) = 0, 'task_pull_requests visible without a workspace';
  ASSERT (SELECT count(*) FROM calendar_feeds) = 0, 'calendar_feeds visible without a workspace';
  RAISE NOTICE 'PASS  with no workspace chosen, Sara sees only her own list: A and B';
END $$;

SELECT set_config('app.user_id', 'proof-lee', true);
DO $$
BEGIN
  ASSERT (SELECT array_agg(name) FROM workspaces) = ARRAY['Workspace B'], 'wrong workspace list for Lee';
  ASSERT (SELECT array_agg(user_id) FROM workspace_members) = ARRAY['proof-lee'], 'wrong memberships for Lee';
  RAISE NOTICE 'PASS  with no workspace chosen, Lee sees only B';
END $$;

SELECT set_config('app.user_id', '', true);
DO $$
BEGIN
  ASSERT (SELECT count(*) FROM workspaces) = 0, 'workspaces visible to nobody';
  ASSERT (SELECT count(*) FROM workspace_members) = 0, 'workspace_members visible to nobody';
  ASSERT (SELECT count(*) FROM invites) = 0, 'invites visible to nobody';
  ASSERT (SELECT count(*) FROM audit_log) = 0, 'audit_log visible to nobody';
  ASSERT (SELECT count(*) FROM projects) = 0, 'projects visible to nobody';
  ASSERT (SELECT count(*) FROM tasks) = 0, 'tasks visible to nobody';
  ASSERT (SELECT count(*) FROM task_dependencies) = 0, 'task_dependencies visible to nobody';
  ASSERT (SELECT count(*) FROM comments) = 0, 'comments visible to nobody';
  ASSERT (SELECT count(*) FROM messages) = 0, 'messages visible to nobody';
  ASSERT (SELECT count(*) FROM message_mentions) = 0, 'message_mentions visible to nobody';
  ASSERT (SELECT count(*) FROM custom_roles) = 0, 'custom_roles visible to nobody';
  ASSERT (SELECT count(*) FROM suggestions) = 0, 'suggestions visible to nobody';
  ASSERT (SELECT count(*) FROM ai_usage) = 0, 'ai_usage visible to nobody';
  ASSERT (SELECT count(*) FROM documents) = 0, 'documents visible to nobody';
  ASSERT (SELECT count(*) FROM doc_folders) = 0, 'folders visible to nobody';
  ASSERT (SELECT count(*) FROM document_files) = 0, 'files visible to nobody';
  ASSERT (SELECT count(*) FROM decisions) = 0, 'decisions visible to nobody';
  ASSERT (SELECT count(*) FROM search_items) = 0, 'search_items visible to nobody';
  ASSERT (SELECT count(*) FROM github_connections) = 0, 'github_connections visible to nobody';
  ASSERT (SELECT count(*) FROM task_pull_requests) = 0, 'task_pull_requests visible to nobody';
  ASSERT (SELECT count(*) FROM calendar_feeds) = 0, 'calendar_feeds visible to nobody';
  RAISE NOTICE 'PASS  with no user and no workspace, all 21 tables are empty';
END $$;

-- Holding an invite link -------------------------------------------------------

SELECT set_config('app.invite_hash', 'proof-b', true);
DO $$
DECLARE
  changed int;
BEGIN
  ASSERT (SELECT array_agg(token_hash) FROM invites) = ARRAY['proof-b'], 'a link shows the wrong invites';
  ASSERT (SELECT array_agg(name) FROM workspaces) = ARRAY['Workspace B'], 'a link shows the wrong workspaces';
  ASSERT (SELECT count(*) FROM workspace_members) = 0, 'a link shows members';
  ASSERT (SELECT count(*) FROM audit_log) = 0, 'a link shows the audit log';
  ASSERT (SELECT count(*) FROM projects) = 0, 'a link shows projects';
  ASSERT (SELECT count(*) FROM tasks) = 0, 'a link shows tasks';
  ASSERT (SELECT count(*) FROM task_dependencies) = 0, 'a link shows dependencies';
  ASSERT (SELECT count(*) FROM comments) = 0, 'a link shows comments';
  ASSERT (SELECT count(*) FROM messages) = 0, 'a link shows messages';
  ASSERT (SELECT count(*) FROM message_mentions) = 0, 'a link shows mentions';
  ASSERT (SELECT count(*) FROM custom_roles) = 0, 'a link shows a role that it does not give';
  ASSERT (SELECT count(*) FROM suggestions) = 0, 'a link shows suggestions';
  ASSERT (SELECT count(*) FROM ai_usage) = 0, 'a link shows the use of the AI';
  ASSERT (SELECT count(*) FROM documents) = 0, 'a link shows documents';
  ASSERT (SELECT count(*) FROM doc_folders) = 0, 'a link shows folders';
  ASSERT (SELECT count(*) FROM document_files) = 0, 'a link shows files';
  ASSERT (SELECT count(*) FROM decisions) = 0, 'a link shows decisions';
  ASSERT (SELECT count(*) FROM search_items) = 0, 'a link shows search_items';
  ASSERT (SELECT count(*) FROM github_connections) = 0, 'a link shows a connection to GitHub';
  ASSERT (SELECT count(*) FROM task_pull_requests) = 0, 'a link shows pull requests';
  ASSERT (SELECT count(*) FROM calendar_feeds) = 0, 'a link shows calendar links';
  UPDATE invites SET role = 'admin';
  GET DIAGNOSTICS changed = ROW_COUNT;
  ASSERT changed = 0, 'a link can change its invite';
  RAISE NOTICE 'PASS  an invite link to B shows that invite and B''s name, and changes nothing';
END $$;

-- Called by GitHub, or by a calendar app ---------------------------------------

SELECT set_config('app.invite_hash', '', true),
       set_config('app.connection_id', 'bbbbbbbb-0000-4000-8000-000000000007', true),
       set_config('app.calendar_hash', 'proof-calendar-b', true);
DO $$
DECLARE
  changed int;
BEGIN
  ASSERT (SELECT array_agg(repository) FROM github_connections) = ARRAY['proof/b'], 'shows the wrong connections';
  ASSERT (SELECT array_agg(token_hash) FROM calendar_feeds) = ARRAY['proof-calendar-b'], 'shows the wrong calendars';
  ASSERT (SELECT count(*) FROM workspaces) = 0, 'shows a workspace';
  ASSERT (SELECT count(*) FROM projects) = 0, 'shows projects';
  ASSERT (SELECT count(*) FROM tasks) = 0, 'shows tasks';
  ASSERT (SELECT count(*) FROM task_pull_requests) = 0, 'shows pull requests';
  DELETE FROM github_connections;
  GET DIAGNOSTICS changed = ROW_COUNT;
  ASSERT changed = 0, 'can remove its connection';
  RAISE NOTICE 'PASS  a call from GitHub or a calendar finds its own row, and nothing else';
END $$;

ROLLBACK;
