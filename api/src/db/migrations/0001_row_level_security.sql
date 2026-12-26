-- Who may touch which rows. Written by hand, so every rule can be read here.
--
-- Two separate checks protect each table:
--   GRANT  = which commands a login may run on the table at all.
--   POLICY = which rows those commands can see or write.

-- 1. The current workspace and user ------------------------------------------
-- The app sets these two values at the start of each transaction.
-- A missing value reads as NULL, and "id = NULL" is never true, so forgetting
-- to set it shows no rows. nullif is needed because Postgres resets the value
-- to an empty string, not NULL, when a transaction ends on a reused connection.

CREATE FUNCTION current_workspace_id() RETURNS uuid
LANGUAGE sql STABLE
AS $$ SELECT nullif(current_setting('app.workspace_id', true), '')::uuid $$;
--> statement-breakpoint
CREATE FUNCTION current_user_id() RETURNS text
LANGUAGE sql STABLE
AS $$ SELECT nullif(current_setting('app.user_id', true), '') $$;
--> statement-breakpoint

-- 2. Commands the app login may run ------------------------------------------
-- A new login starts with no rights on our tables, so anything not listed here
-- is refused.

-- The login library needs full use of its own four tables.
GRANT SELECT, INSERT, UPDATE, DELETE ON "user", session, account, verification TO driftline_app;
--> statement-breakpoint
-- No DELETE: deleting a workspace only sets deleted_at.
GRANT SELECT, INSERT, UPDATE ON workspaces TO driftline_app;
--> statement-breakpoint
-- DELETE is allowed: removing a member removes the row.
GRANT SELECT, INSERT, UPDATE, DELETE ON workspace_members TO driftline_app;
--> statement-breakpoint
-- No DELETE: a cancelled invite gets revoked_at.
GRANT SELECT, INSERT, UPDATE ON invites TO driftline_app;
--> statement-breakpoint
-- No UPDATE and no DELETE: history can be added to and read, never rewritten.
GRANT SELECT, INSERT ON audit_log TO driftline_app;
--> statement-breakpoint

-- 3. Turn row-level security on ----------------------------------------------
-- ENABLE applies the policies to normal logins. FORCE also applies them to
-- driftline_owner, which owns the tables and would otherwise skip them.

ALTER TABLE workspaces ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE workspaces FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE workspace_members ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE workspace_members FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE invites ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE invites FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE audit_log FORCE ROW LEVEL SECURITY;
--> statement-breakpoint

-- 4. Inside one workspace ----------------------------------------------------
-- USING decides which existing rows are visible.
-- WITH CHECK decides which new or changed rows may be saved.

CREATE POLICY current_workspace ON workspaces
  USING (id = current_workspace_id())
  WITH CHECK (id = current_workspace_id());
--> statement-breakpoint
CREATE POLICY current_workspace ON workspace_members
  USING (workspace_id = current_workspace_id())
  WITH CHECK (workspace_id = current_workspace_id());
--> statement-breakpoint
CREATE POLICY current_workspace ON invites
  USING (workspace_id = current_workspace_id())
  WITH CHECK (workspace_id = current_workspace_id());
--> statement-breakpoint
CREATE POLICY read_current_workspace ON audit_log
  FOR SELECT
  USING (workspace_id = current_workspace_id());
--> statement-breakpoint
-- The recorded person must be the current user, so nobody can be framed.
CREATE POLICY add_as_current_user ON audit_log
  FOR INSERT
  WITH CHECK (workspace_id = current_workspace_id() AND actor_user_id = current_user_id());
--> statement-breakpoint

-- 5. The "my workspaces" list ------------------------------------------------
-- Before a workspace is chosen, a user may read their own memberships and the
-- workspaces they point to. Both rules switch off once a workspace is set, so
-- inside workspace A nothing from workspace B shows, not even your own row.

CREATE POLICY read_own_memberships ON workspace_members
  FOR SELECT
  USING (current_workspace_id() IS NULL AND user_id = current_user_id());
--> statement-breakpoint
-- The inner query obeys read_own_memberships, so it finds only your own rows.
CREATE POLICY read_own_workspaces ON workspaces
  FOR SELECT
  USING (
    current_workspace_id() IS NULL
    AND id IN (SELECT workspace_id FROM workspace_members WHERE user_id = current_user_id())
  );
