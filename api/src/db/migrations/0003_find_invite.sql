-- Lets a person who holds an invite link find that one invite.
--
-- They are not a member yet, so the other policies hide the whole workspace from
-- them. The proof is the secret in the link: the app sets its hash here, and only
-- the invite with exactly that hash becomes visible.

CREATE FUNCTION current_invite_hash() RETURNS text
LANGUAGE sql STABLE
AS $$ SELECT nullif(current_setting('app.invite_hash', true), '') $$;
--> statement-breakpoint
-- A used, cancelled or expired invite is never shown, so its link stops working.
CREATE POLICY read_invite_by_link ON invites
  FOR SELECT
  USING (
    current_workspace_id() IS NULL
    AND token_hash = current_invite_hash()
    AND accepted_at IS NULL
    AND revoked_at IS NULL
    AND expires_at > now()
  );
--> statement-breakpoint
-- The invite page shows the workspace's name. The inner query obeys the policy
-- above, so it finds only the workspace of that one invite.
CREATE POLICY read_invited_workspace ON workspaces
  FOR SELECT
  USING (
    current_workspace_id() IS NULL
    AND id IN (SELECT workspace_id FROM invites WHERE token_hash = current_invite_hash())
  );
