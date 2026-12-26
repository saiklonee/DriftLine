import { EnvelopeSimpleIcon } from '@phosphor-icons/react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { Invite } from '@driftline/shared';
import { revokeInvite } from '../lib/api';
import { queryKeys, useInvites } from '../lib/queries';
import { RoleChip } from './RoleChip';
import { Button } from './ui/Button';
import { FormError } from './ui/Messages';

/** People who were invited and have not joined yet. Shows nothing if there are none. */
export function OpenInvites({ workspaceId }: { workspaceId: string }) {
  const invites = useInvites(workspaceId);
  const queryClient = useQueryClient();
  const cancel = useMutation({
    mutationFn: (inviteId: string) => revokeInvite(workspaceId, inviteId),
    // Also after an error: someone else may have cancelled or used it already.
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.workspaces }),
  });
  const error = invites.error ?? cancel.error;
  if (!error && !invites.data?.length) return null;

  return (
    <section className="mt-10">
      <h2 className="heading text-lg">Waiting to join</h2>
      {error && (
        <div className="mt-3">
          <FormError error={error} onClose={cancel.error ? cancel.reset : undefined} />
        </div>
      )}
      <ul className="mt-4 divide-y divide-line border-y border-line">
        {invites.data?.map((invite) => (
          <li key={invite.id} className="flex items-center gap-3 py-3">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-dashed border-field text-muted">
              <EnvelopeSimpleIcon size={16} aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{invite.email}</span>
              <span className="block text-[13px] text-muted wrap-anywhere">
                Invited by {invite.invitedBy}, {expiry(invite)}
              </span>
            </span>
            <span className="max-sm:hidden">
              <RoleChip role={invite.role} />
            </span>
            <Button
              look="ghost"
              isBusy={cancel.isPending && cancel.variables === invite.id}
              onClick={() => cancel.mutate(invite.id)}
              aria-label={`Cancel the invite for ${invite.email}`}
            >
              Cancel
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function expiry(invite: Invite) {
  const days = Math.ceil((invite.expiresAt.getTime() - Date.now()) / (24 * 60 * 60 * 1000));
  return days <= 1 ? 'expires within a day' : `expires in ${days} days`;
}
