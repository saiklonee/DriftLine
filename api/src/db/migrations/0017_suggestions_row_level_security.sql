-- Suggestions of the AI. 0001_row_level_security.sql explains how this works.

-- The app adds suggestions and writes down the decision. What was proposed, and the words
-- it came from, can never be changed afterwards: they are the proof for the audit log.
GRANT SELECT, INSERT ON suggestions TO driftline_app;
--> statement-breakpoint
GRANT UPDATE (status, approved, decided_by, decided_at) ON suggestions TO driftline_app;
--> statement-breakpoint
ALTER TABLE suggestions ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE suggestions FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY current_workspace ON suggestions
  USING (workspace_id = current_workspace_id())
  WITH CHECK (workspace_id = current_workspace_id());
--> statement-breakpoint

-- A counter: one row for each workspace and day.
GRANT SELECT, INSERT ON ai_usage TO driftline_app;
--> statement-breakpoint
GRANT UPDATE (calls) ON ai_usage TO driftline_app;
--> statement-breakpoint
ALTER TABLE ai_usage ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE ai_usage FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY current_workspace ON ai_usage
  USING (workspace_id = current_workspace_id())
  WITH CHECK (workspace_id = current_workspace_id());
