-- The same protection as in 0001_row_level_security.sql, for projects, tasks,
-- links between tasks, and comments. Read that file first: it explains the words.

-- 1. Commands the app login may run ------------------------------------------
-- No DELETE on these three: deleting only sets deleted_at.
GRANT SELECT, INSERT, UPDATE ON projects, tasks, comments TO driftline_app;
--> statement-breakpoint
-- A link is added or removed, never changed.
GRANT SELECT, INSERT, DELETE ON task_dependencies TO driftline_app;
--> statement-breakpoint

-- 2. Turn row-level security on ----------------------------------------------
ALTER TABLE projects ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE projects FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE tasks ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE tasks FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE task_dependencies ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE task_dependencies FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE comments ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE comments FORCE ROW LEVEL SECURITY;
--> statement-breakpoint

-- 3. Only rows of the current workspace --------------------------------------
CREATE POLICY current_workspace ON projects
  USING (workspace_id = current_workspace_id())
  WITH CHECK (workspace_id = current_workspace_id());
--> statement-breakpoint
CREATE POLICY current_workspace ON tasks
  USING (workspace_id = current_workspace_id())
  WITH CHECK (workspace_id = current_workspace_id());
--> statement-breakpoint
CREATE POLICY current_workspace ON task_dependencies
  USING (workspace_id = current_workspace_id())
  WITH CHECK (workspace_id = current_workspace_id());
--> statement-breakpoint
CREATE POLICY current_workspace ON comments
  USING (workspace_id = current_workspace_id())
  WITH CHECK (workspace_id = current_workspace_id());
