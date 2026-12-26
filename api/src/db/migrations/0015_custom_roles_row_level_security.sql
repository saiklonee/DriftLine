-- The same protection as in 0001_row_level_security.sql, for the roles that owners make.

-- DELETE is allowed: deleting a role removes the row. The audit log keeps its name.
GRANT SELECT, INSERT, UPDATE, DELETE ON custom_roles TO driftline_app;
--> statement-breakpoint
ALTER TABLE custom_roles ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE custom_roles FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY current_workspace ON custom_roles
  USING (workspace_id = current_workspace_id())
  WITH CHECK (workspace_id = current_workspace_id());
--> statement-breakpoint
-- The "my workspaces" list shows your role in each one. The inner query obeys the policy
-- read_own_memberships, so it finds only your own rows.
CREATE POLICY read_own_custom_roles ON custom_roles
  FOR SELECT
  USING (
    current_workspace_id() IS NULL
    AND id IN (SELECT custom_role_id FROM workspace_members WHERE user_id = current_user_id())
  );
--> statement-breakpoint
-- The invite page shows the role you would get. The inner query obeys the policy
-- read_invite_by_link, so it finds only the role of that one invite.
CREATE POLICY read_invited_custom_role ON custom_roles
  FOR SELECT
  USING (
    current_workspace_id() IS NULL
    AND id IN (SELECT custom_role_id FROM invites WHERE token_hash = current_invite_hash())
  );
