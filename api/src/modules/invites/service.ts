import { and, asc, count, eq, gt, isNull } from 'drizzle-orm';
import type { CurrentUser, Invite, InvitePreview, NewInvite, Workspace } from '@driftline/shared';
import { writeAudit } from '../../audit.js';
import { user } from '../../db/auth-schema.js';
import { customRoles, invites, workspaceMembers, workspaces } from '../../db/schema.js';
import {
  InvalidInviteError,
  withInvite,
  withInvitedWorkspace,
  withWorkspace,
  type WorkspaceTx,
} from '../../db/withWorkspace.js';
import { inviteEmail } from '../../email/emails.js';
import { isEmailReady, type Email } from '../../email/provider.js';
import { HttpError } from '../../errors.js';
import {
  findCustomRole,
  lockWorkspace,
  requirePermission,
  roleInWords,
  roleToGive,
  type Actor,
} from '../access.js';
import { hashToken, newToken } from '../token.js';
import { workspaceFields } from '../workspaces/service.js';

const ONE_DAY = 24 * 60 * 60 * 1000;
const SEVEN_DAYS = 7 * ONE_DAY;
/** Else someone could use us to send emails to thousands of strangers. */
const MOST_EMAILS_PER_DAY = 20;

/** The role that the invite gives. These columns need a left join on `givesCustomRole`. */
const invitedAccess = {
  role: invites.role,
  customRole: { id: customRoles.id, name: customRoles.name, powers: customRoles.powers },
};
const givesCustomRole = and(
  eq(customRoles.workspaceId, invites.workspaceId),
  eq(customRoles.id, invites.customRoleId),
);

export async function listInvites(userId: string, workspaceId: string): Promise<Invite[]> {
  return withWorkspace(userId, workspaceId, (tx, access) => {
    requirePermission(access, 'invites.manage');
    return tx
      .select({
        id: invites.id,
        email: invites.email,
        ...invitedAccess,
        invitedBy: user.name,
        expiresAt: invites.expiresAt,
      })
      .from(invites)
      .innerJoin(user, eq(user.id, invites.invitedBy))
      .leftJoin(customRoles, givesCustomRole)
      .where(and(eq(invites.workspaceId, workspaceId), isOpen()))
      .orderBy(asc(invites.email));
  });
}

/** Returns the secret for the link, and the email to send, if emails are on. This is the
    only time anyone can see the secret. */
export async function createInvite(
  actor: Actor,
  workspaceId: string,
  inviter: string,
  { email, ...choice }: NewInvite,
): Promise<{ token: string; email: Email | null }> {
  const token = newToken();
  return withWorkspace(actor.userId, workspaceId, async (tx, access) => {
    requirePermission(access, 'invites.manage');
    // Two admins inviting the same person must take turns, or both would pass this check.
    const workspace = await lockWorkspace(tx, workspaceId);
    const chosen = await roleToGive(tx, workspaceId, access, choice);
    await checkCanBeInvited(tx, workspaceId, email);

    const [invite] = await tx
      .insert(invites)
      .values({
        workspaceId,
        email,
        ...choice,
        tokenHash: hashToken(token),
        invitedBy: actor.userId,
        expiresAt: new Date(Date.now() + SEVEN_DAYS),
      })
      .returning({ id: invites.id });
    await writeAudit(tx, {
      workspaceId,
      actorUserId: actor.userId,
      requestId: actor.requestId,
      action: 'invite.created',
      entityType: 'invite',
      entityId: invite!.id,
      after: { email, ...roleInWords(chosen) },
    });
    if (!isEmailReady() || (await countToday(tx, workspaceId)) > MOST_EMAILS_PER_DAY) {
      return { token, email: null };
    }
    const link = `${process.env.BETTER_AUTH_URL}/invite#${token}`;
    return { token, email: inviteEmail(email, inviter, workspace.name, link) };
  });
}

/** Also the cancelled ones, because their emails were sent. */
async function countToday(tx: WorkspaceTx, workspaceId: string) {
  // An invite ends 7 days after it was made, so these were made in the last 24 hours.
  const madeToday = gt(invites.expiresAt, new Date(Date.now() + SEVEN_DAYS - ONE_DAY));
  const [made] = await tx
    .select({ count: count() })
    .from(invites)
    .where(and(eq(invites.workspaceId, workspaceId), madeToday));
  return made!.count;
}

export async function revokeInvite(
  actor: Actor,
  workspaceId: string,
  inviteId: string,
): Promise<void> {
  await withWorkspace(actor.userId, workspaceId, async (tx, access) => {
    requirePermission(access, 'invites.manage');
    await lockWorkspace(tx, workspaceId);
    const [revoked] = await tx
      .update(invites)
      .set({ revokedAt: new Date() })
      .where(and(eq(invites.workspaceId, workspaceId), eq(invites.id, inviteId), isOpen()))
      .returning({ email: invites.email, role: invites.role });
    if (!revoked)
      throw new HttpError(404, 'This invite was already used, cancelled or has expired.');
    await writeAudit(tx, {
      workspaceId,
      actorUserId: actor.userId,
      requestId: actor.requestId,
      action: 'invite.revoked',
      entityType: 'invite',
      entityId: inviteId,
      before: revoked,
    });
  });
}

/** What the invite page shows. Holding the link is enough, so no login is needed. */
export async function previewInvite(token: string): Promise<InvitePreview> {
  const inviteHash = hashToken(token);
  return withInvite(inviteHash, async (tx) => {
    const [preview] = await tx
      .select({
        workspaceId: workspaces.id,
        workspaceName: workspaces.name,
        workspaceLogo: workspaces.logo,
        email: invites.email,
        ...invitedAccess,
        invitedBy: user.name,
      })
      .from(invites)
      .innerJoin(workspaces, eq(workspaces.id, invites.workspaceId))
      .innerJoin(user, eq(user.id, invites.invitedBy))
      .leftJoin(customRoles, givesCustomRole)
      .where(and(eq(invites.tokenHash, inviteHash), isNull(workspaces.deletedAt)));
    if (!preview) throw new InvalidInviteError();
    return preview;
  });
}

export async function acceptInvite(
  me: CurrentUser,
  requestId: string,
  token: string,
): Promise<Workspace> {
  return withInvitedWorkspace(me.id, hashToken(token), async (tx, invite) => {
    const { workspaceId } = invite;
    // A forwarded link must not let someone else in.
    if (invite.email !== me.email) {
      throw new HttpError(403, `This invite is for ${invite.email}. Log in with that address.`);
    }

    await lockWorkspace(tx, workspaceId);
    // Marks the invite as used only if it is still open. If two requests arrive
    // together, the second one waited for the lock, finds it used, and gets nothing.
    const [used] = await tx
      .update(invites)
      .set({ acceptedAt: new Date() })
      .where(and(eq(invites.id, invite.id), isOpen()))
      .returning({ role: invites.role, customRoleId: invites.customRoleId });
    if (!used) throw new InvalidInviteError();

    const access = {
      role: used.role,
      customRole: await findCustomRole(tx, workspaceId, used.customRoleId),
    };
    await tx.insert(workspaceMembers).values({ workspaceId, userId: me.id, ...used });
    await writeAudit(tx, {
      workspaceId,
      actorUserId: me.id,
      requestId,
      action: 'member.joined',
      entityType: 'member',
      entityId: me.id,
      after: { ...roleInWords(access), inviteId: invite.id },
    });

    const [workspace] = await tx
      .select(workspaceFields)
      .from(workspaces)
      .where(and(eq(workspaces.id, workspaceId), isNull(workspaces.deletedAt)));
    // Deleted a moment ago. Throwing undoes everything above.
    if (!workspace) throw new InvalidInviteError();
    return { ...workspace, ...access };
  });
}

async function checkCanBeInvited(tx: WorkspaceTx, workspaceId: string, email: string) {
  const [member] = await tx
    .select({ userId: user.id })
    .from(workspaceMembers)
    .innerJoin(user, eq(user.id, workspaceMembers.userId))
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(user.email, email)));
  if (member) throw new HttpError(409, 'This person is already in the workspace.');

  const [invite] = await tx
    .select({ id: invites.id })
    .from(invites)
    .where(and(eq(invites.workspaceId, workspaceId), eq(invites.email, email), isOpen()));
  if (invite) {
    throw new HttpError(409, 'This person already has an invite. Cancel it to make a new link.');
  }
}

/** Not used, not cancelled, and not expired. */
function isOpen() {
  return and(
    isNull(invites.acceptedAt),
    isNull(invites.revokedAt),
    gt(invites.expiresAt, new Date()),
  );
}
