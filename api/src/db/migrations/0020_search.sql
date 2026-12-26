-- Keeps search_items up to date. A trigger is a function that Postgres runs by itself after
-- each change of a row, in the same transaction. So the search can never miss a change, and
-- something deleted cannot be found any more. The functions have the rights of the app, so
-- row-level security applies to them as well.

-- Puts one thing into the search, in pieces of 1,000 characters. The pieces overlap a
-- little, so that a sentence is not lost where two of them meet.
CREATE FUNCTION put_in_search(
  of_workspace uuid, of_project uuid, of_kind search_kind, of_item uuid,
  title text, body text, is_deleted boolean
) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  pieces int := CASE WHEN is_deleted THEN 0 ELSE ceil(length(body) / 1000.0) END;
BEGIN
  DELETE FROM search_items
  WHERE workspace_id = of_workspace AND kind = of_kind AND item_id = of_item
    AND (part > pieces OR (part = 0 AND (is_deleted OR title IS NULL)));

  INSERT INTO search_items (workspace_id, project_id, kind, item_id, part, text)
  SELECT of_workspace, of_project, of_kind, of_item, 0, title
  WHERE title IS NOT NULL AND NOT is_deleted
  UNION ALL
  SELECT of_workspace, of_project, of_kind, of_item, piece,
         substr(body, (piece - 1) * 1000 + 1, 1100)
  FROM generate_series(1, pieces) AS piece
  ON CONFLICT (workspace_id, kind, item_id, part) DO UPDATE
    -- The embedding belongs to the old text, so it has to be made again.
    SET text = excluded.text, embedding = NULL
    WHERE search_items.text <> excluded.text;
END $$;
--> statement-breakpoint

CREATE FUNCTION search_task() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM put_in_search(NEW.workspace_id, NEW.project_id, 'task', NEW.id,
                        NEW.title, NEW.description, NEW.deleted_at IS NOT NULL);
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER search_task AFTER INSERT OR UPDATE OF title, description, deleted_at ON tasks
  FOR EACH ROW EXECUTE FUNCTION search_task();
--> statement-breakpoint

CREATE FUNCTION search_document() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM put_in_search(NEW.workspace_id, NEW.project_id, 'document', NEW.id,
                        NEW.title, NEW.body, NEW.deleted_at IS NOT NULL);
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER search_document AFTER INSERT OR UPDATE OF title, body, deleted_at ON documents
  FOR EACH ROW EXECUTE FUNCTION search_document();
--> statement-breakpoint

CREATE FUNCTION search_message() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM put_in_search(NEW.workspace_id, NEW.project_id, 'message', NEW.id,
                        NULL, NEW.body, NEW.deleted_at IS NOT NULL);
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER search_message AFTER INSERT OR UPDATE OF deleted_at ON messages
  FOR EACH ROW EXECUTE FUNCTION search_message();
--> statement-breakpoint

CREATE FUNCTION search_decision() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM put_in_search(NEW.workspace_id, NEW.project_id, 'decision', NEW.id,
                        NULL, NEW.text, NEW.deleted_at IS NOT NULL);
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER search_decision AFTER INSERT OR UPDATE OF deleted_at ON decisions
  FOR EACH ROW EXECUTE FUNCTION search_decision();
--> statement-breakpoint

-- A comment does not know its project, but its task does.
CREATE FUNCTION search_comment() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM put_in_search(NEW.workspace_id, tasks.project_id, 'comment', NEW.id,
                        NULL, NEW.body, NEW.deleted_at IS NOT NULL)
  FROM tasks WHERE tasks.workspace_id = NEW.workspace_id AND tasks.id = NEW.task_id;
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER search_comment AFTER INSERT OR UPDATE OF body, deleted_at ON comments
  FOR EACH ROW EXECUTE FUNCTION search_comment();
--> statement-breakpoint

-- Everything that was written before today. This file runs as the owner of the tables, and
-- "FORCE" hides all rows from the owner too. So it is off for this one step. All of it is
-- one transaction, and it locks these tables: nobody else can see them in between.
ALTER TABLE tasks NO FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE messages NO FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE comments NO FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE search_items NO FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
SELECT count(put_in_search(workspace_id, project_id, 'task', id, title, description, false))
FROM tasks WHERE deleted_at IS NULL;
--> statement-breakpoint
SELECT count(put_in_search(workspace_id, project_id, 'message', id, NULL, body, false))
FROM messages WHERE deleted_at IS NULL;
--> statement-breakpoint
SELECT count(put_in_search(c.workspace_id, t.project_id, 'comment', c.id, NULL, c.body, false))
FROM comments c JOIN tasks t ON t.workspace_id = c.workspace_id AND t.id = c.task_id
WHERE c.deleted_at IS NULL;
--> statement-breakpoint
ALTER TABLE tasks FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE messages FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE comments FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE search_items FORCE ROW LEVEL SECURITY;
