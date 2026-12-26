-- The same protection as in 0001_row_level_security.sql, for chat messages.

-- Messages can be added and read. The only thing that may change is deleted_at, so
-- nobody can put other words in someone's mouth, not even through a bug in the app.
GRANT SELECT, INSERT ON messages TO driftline_app;
--> statement-breakpoint
GRANT UPDATE (deleted_at) ON messages TO driftline_app;
--> statement-breakpoint
ALTER TABLE messages ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE messages FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY current_workspace ON messages
  USING (workspace_id = current_workspace_id())
  WITH CHECK (workspace_id = current_workspace_id());
