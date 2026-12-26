-- GitHub, pull requests and calendars. 0001_row_level_security.sql explains how this works.

GRANT SELECT, INSERT, DELETE ON github_connections, task_pull_requests, calendar_feeds TO driftline_app;
--> statement-breakpoint
GRANT UPDATE (repository, confirmed_at) ON github_connections TO driftline_app;
--> statement-breakpoint
GRANT UPDATE (title, url, state, author, changed_at) ON task_pull_requests TO driftline_app;
--> statement-breakpoint
-- A new link replaces the old one.
GRANT UPDATE (token_hash, created_at) ON calendar_feeds TO driftline_app;
--> statement-breakpoint

ALTER TABLE github_connections ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE github_connections FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY current_workspace ON github_connections
  USING (workspace_id = current_workspace_id())
  WITH CHECK (workspace_id = current_workspace_id());
--> statement-breakpoint

ALTER TABLE task_pull_requests ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE task_pull_requests FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY current_workspace ON task_pull_requests
  USING (workspace_id = current_workspace_id())
  WITH CHECK (workspace_id = current_workspace_id());
--> statement-breakpoint

ALTER TABLE calendar_feeds ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE calendar_feeds FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY current_workspace ON calendar_feeds
  USING (workspace_id = current_workspace_id())
  WITH CHECK (workspace_id = current_workspace_id());
--> statement-breakpoint

-- GitHub and calendar apps do not know our workspaces. They only bring the id or the
-- secret from their address. Like an invite link (0003_find_invite.sql), it shows exactly
-- one row, for reading. That row says where the call belongs.

CREATE FUNCTION current_connection_id() RETURNS uuid
LANGUAGE sql STABLE
AS $$ SELECT nullif(current_setting('app.connection_id', true), '')::uuid $$;
--> statement-breakpoint
CREATE POLICY read_connection_by_id ON github_connections
  FOR SELECT
  USING (current_workspace_id() IS NULL AND id = current_connection_id());
--> statement-breakpoint
CREATE FUNCTION current_calendar_hash() RETURNS text
LANGUAGE sql STABLE
AS $$ SELECT nullif(current_setting('app.calendar_hash', true), '') $$;
--> statement-breakpoint
CREATE POLICY read_calendar_by_link ON calendar_feeds
  FOR SELECT
  USING (current_workspace_id() IS NULL AND token_hash = current_calendar_hash());
