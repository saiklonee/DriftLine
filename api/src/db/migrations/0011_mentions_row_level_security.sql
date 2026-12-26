-- The same protection as in 0001_row_level_security.sql, for mentions.

-- A message never changes, so what it mentions never changes either.
GRANT SELECT, INSERT ON message_mentions TO driftline_app;
--> statement-breakpoint
ALTER TABLE message_mentions ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE message_mentions FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY current_workspace ON message_mentions
  USING (workspace_id = current_workspace_id())
  WITH CHECK (workspace_id = current_workspace_id());
