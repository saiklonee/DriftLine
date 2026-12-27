-- Folders and uploaded files. 0001_row_level_security.sql explains how this works.

-- A folder can be renamed or deleted. Its documents move out of it first.
GRANT SELECT, INSERT, DELETE ON doc_folders TO driftline_app;
--> statement-breakpoint
GRANT UPDATE (name) ON doc_folders TO driftline_app;
--> statement-breakpoint
GRANT UPDATE (folder_id) ON documents TO driftline_app;
--> statement-breakpoint
-- The bytes of a file never change. They are deleted with the file, so the database does not
-- fill up with files that nobody can see.
GRANT SELECT, INSERT, DELETE ON document_files TO driftline_app;
--> statement-breakpoint

ALTER TABLE doc_folders ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE doc_folders FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY current_workspace ON doc_folders
  USING (workspace_id = current_workspace_id())
  WITH CHECK (workspace_id = current_workspace_id());
--> statement-breakpoint

ALTER TABLE document_files ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE document_files FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY current_workspace ON document_files
  USING (workspace_id = current_workspace_id())
  WITH CHECK (workspace_id = current_workspace_id());
