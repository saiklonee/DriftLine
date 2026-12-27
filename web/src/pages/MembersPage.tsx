import { IdentificationBadgeIcon, UserPlusIcon } from '@phosphor-icons/react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { can, canManageMember, type Access, type Member } from '@driftline/shared';
import { Avatar } from '../components/Avatar';
import { InviteDialog } from '../components/InviteDialog';
import { JobTitleDialog } from '../components/JobTitleDialog';
import { MemberMenu } from '../components/MemberMenu';
import { OpenInvites } from '../components/OpenInvites';
import { RoleChip } from '../components/RoleChip';
import { WorkspaceBar } from '../components/WorkspaceBar';
import { Button, buttonStyle } from '../components/ui/Button';
import { Dialog } from '../components/ui/Dialog';
import { FormError, LoadError } from '../components/ui/Messages';
import { changeRole, removeMember } from '../lib/api';
import { queryKeys, useCurrentUser, useMembers } from '../lib/queries';
import { roleName, toChoice } from '../lib/roles';
import { useWorkspace } from '../lib/shell';

export function MembersPage() {
  const workspace = useWorkspace();
  const members = useMembers(workspace.id);
  const [isInviting, setIsInviting] = useState(false);
  const isGuest = useCurrentUser().data?.isGuest;
  // Invites send emails, so a guest cannot send them.
  const canInvite = can(workspace, 'invites.manage') && !isGuest;

  return (
    <>
      <title>{`${workspace.name} members | Driftline`}</title>
      <WorkspaceBar path={[{ name: 'Members' }]} />
      <div className="mx-auto w-full max-w-3xl px-5 py-8 md:px-10 md:py-10">
        <div className="flex min-h-9 items-center justify-between gap-3">
          <h1 className="heading text-2xl">Members</h1>
          <div className="flex gap-2">
            <Link to="roles" className={buttonStyle({ look: 'quiet' })}>
              <IdentificationBadgeIcon size={17} className="text-muted" aria-hidden />
              Roles
            </Link>
            {canInvite && (
              <Button onClick={() => setIsInviting(true)}>
                <UserPlusIcon size={17} weight="bold" aria-hidden />
                Invite
              </Button>
            )}
          </div>
        </div>
        {members.isPending && <LoadingMembers />}
        {members.isError && (
          <LoadError error={members.error} onRetry={() => void members.refetch()} />
        )}
        {members.data && <MemberList members={members.data} />}
        {canInvite && <OpenInvites workspaceId={workspace.id} />}
      </div>
      <InviteDialog workspaceId={workspace.id} open={isInviting} onOpenChange={setIsInviting} />
    </>
  );
}

function MemberList({ members }: { members: Member[] }) {
  const myId = useCurrentUser().data?.id;
  const [leaving, setLeaving] = useState<Member | null>(null);
  const [editing, setEditing] = useState<Member | null>(null);
  const owners = members.filter((member) => member.role === 'owner');

  return (
    <>
      <ul className="mt-6 divide-y divide-line border-y border-line">
        {members.map((member) => (
          <MemberRow
            key={member.userId}
            member={member}
            isMe={member.userId === myId}
            isOnlyOwner={member.role === 'owner' && owners.length === 1}
            onEditJobTitle={() => setEditing(member)}
            onRemove={() => setLeaving(member)}
          />
        ))}
      </ul>
      {editing && (
        <JobTitleDialog
          member={editing}
          isMe={editing.userId === myId}
          onClose={() => setEditing(null)}
        />
      )}
      {leaving && (
        <RemoveDialog
          member={leaving}
          isMe={leaving.userId === myId}
          onClose={() => setLeaving(null)}
        />
      )}
    </>
  );
}

type MemberRowProps = {
  member: Member;
  isMe: boolean;
  isOnlyOwner: boolean;
  onEditJobTitle: () => void;
  onRemove: () => void;
};

function MemberRow({ member, isMe, isOnlyOwner, onEditJobTitle, onRemove }: MemberRowProps) {
  const workspace = useWorkspace();
  const queryClient = useQueryClient();
  // Each row saves on its own, so the others stay usable meanwhile.
  const change = useMutation({
    mutationFn: (access: Access) => changeRole(workspace.id, member.userId, toChoice(access)),
    // Your own role is part of the workspace list, so refresh that too.
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.workspaces }),
  });

  return (
    <li className="py-3">
      <div className="flex items-center gap-3">
        <Avatar name={member.name} image={member.image} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">
            {member.name}
            {isMe && <span className="font-normal text-muted"> (you)</span>}
          </span>
          <span className="flex gap-2.5 text-[13px] text-muted">
            {member.jobTitle && (
              <span className="max-w-full shrink-0 truncate text-ink">{member.jobTitle}</span>
            )}
            {isMe && !member.jobTitle && (
              <button
                type="button"
                onClick={onEditJobTitle}
                className="shrink-0 rounded text-accent hover:underline"
              >
                Add your job title
              </button>
            )}
            <span className="truncate">{member.email}</span>
          </span>
        </span>
        {isMe || canManageMember(workspace, member) ? (
          <MemberMenu
            member={member}
            isMe={isMe}
            isOnlyOwner={isOnlyOwner}
            saving={change.isPending ? change.variables : undefined}
            onChangeRole={(access) => change.mutate(access)}
            onEditJobTitle={onEditJobTitle}
            onRemove={onRemove}
          />
        ) : (
          <RoleChip access={member} />
        )}
      </div>
      <div className="mt-2 empty:hidden">
        <FormError error={change.error} onClose={change.reset} />
      </div>
      {/* For screen readers. Everyone else sees it on the button. */}
      <p role="status" className="sr-only">
        {change.isPending && `Saving the role of ${member.name}`}
        {change.isSuccess && `${member.name} is now ${roleName(member)}`}
      </p>
    </li>
  );
}

type RemoveDialogProps = { member: Member; isMe: boolean; onClose: () => void };

function RemoveDialog({ member, isMe, onClose }: RemoveDialogProps) {
  const workspace = useWorkspace();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: () => removeMember(workspace.id, member.userId),
    onSuccess: async () => {
      // Leave first, so this page does not briefly say "not found".
      if (isMe) await navigate('/');
      else onClose();
      await queryClient.invalidateQueries({ queryKey: queryKeys.workspaces });
    },
  });
  const label = isMe ? 'Leave workspace' : 'Remove';

  return (
    <Dialog
      open
      onOpenChange={onClose}
      title={isMe ? `Leave ${workspace.name}?` : `Remove ${member.name}?`}
      description={
        isMe
          ? 'You lose access right away. To come back, you need a new invite.'
          : `They lose access to ${workspace.name} right away. You can invite them again.`
      }
    >
      <div className="mt-6 flex flex-col gap-5">
        <FormError error={remove.error} />
        <div className="flex justify-end gap-2">
          <Button look="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button look="danger" isBusy={remove.isPending} onClick={() => remove.mutate()}>
            {remove.isPending ? 'One moment…' : label}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

function LoadingMembers() {
  return (
    <div role="status" className="mt-6 divide-y divide-line border-y border-line">
      <span className="sr-only">Loading members</span>
      {[1, 2, 3].map((number) => (
        <div key={number} className="flex animate-pulse items-center gap-3 py-3">
          <div className="size-8 rounded-full bg-hover" />
          <div className="flex h-10 flex-col justify-center gap-2">
            <div className="h-3.5 w-28 rounded bg-hover" />
            <div className="h-3 w-44 rounded bg-hover" />
          </div>
        </div>
      ))}
    </div>
  );
}
