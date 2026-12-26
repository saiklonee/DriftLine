-- Documents, decisions and the search. 0001_row_level_security.sql explains how this works.

GRANT SELECT, INSERT ON documents, decisions TO driftline_app;
--> statement-breakpoint
GRANT UPDATE (title, body, version, updated_by, updated_at, deleted_at) ON documents TO driftline_app;
--> statement-breakpoint
-- What was decided cannot be rewritten later. It can only be taken away.
GRANT UPDATE (deleted_at) ON decisions TO driftline_app;
--> statement-breakpoint
-- Written by the triggers in the next migration, which run with the rights of the app.
GRANT SELECT, INSERT, DELETE ON search_items TO driftline_app;
--> statement-breakpoint
GRANT UPDATE (text, embedding) ON search_items TO driftline_app;
--> statement-breakpoint

ALTER TABLE documents ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE documents FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY current_workspace ON documents
  USING (workspace_id = current_workspace_id())
  WITH CHECK (workspace_id = current_workspace_id());
--> statement-breakpoint

ALTER TABLE decisions ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE decisions FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY current_workspace ON decisions
  USING (workspace_id = current_workspace_id())
  WITH CHECK (workspace_id = current_workspace_id());
--> statement-breakpoint

ALTER TABLE search_items ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE search_items FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY current_workspace ON search_items
  USING (workspace_id = current_workspace_id())
  WITH CHECK (workspace_id = current_workspace_id());
