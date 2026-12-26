import { CheckIcon, CopyIcon } from '@phosphor-icons/react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type FormEvent } from 'react';
import type { NewInvite } from '@driftline/shared';
import { createInvite } from '../lib/api';
import { queryKeys } from '../lib/queries';
import { roleAbout, roleKey, toChoice, useRolesToGive } from '../lib/roles';
import { useWorkspace } from '../lib/shell';
import { RoleLabel } from './RoleChip';
import { Button } from './ui/Button';
import { Dialog } from './ui/Dialog';
import { DialogButtons } from './ui/DialogButtons';
import { FormError } from './ui/Messages';
import { TextField } from './ui/TextField';

type Props = { workspaceId: string; open: boolean; onOpenChange: (open: boolean) => void };

export function InviteDialog({ workspaceId, open, onOpenChange }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Invite someone">
      {/* This unmounts with the dialog, so the link is gone once you close it. */}
      <InviteSteps workspaceId={workspaceId} onDone={() => onOpenChange(false)} />
    </Dialog>
  );
}

function InviteSteps({ workspaceId, onDone }: { workspaceId: string; onDone: () => void }) {
  const queryClient = useQueryClient();
  // Nobody can be invited as an owner. An owner can promote them after they join.
  const roles = useRolesToGive(workspaceId, useWorkspace()).filter(({ role }) => role !== 'owner');
  const invite = useMutation({
    mutationFn: (input: NewInvite) => createInvite(workspaceId, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.workspaces }),
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const chosen = roles.find((role) => roleKey(role) === form.get('role'))!;
    invite.mutate({ email: String(form.get('email')), ...toChoice(chosen) } as NewInvite);
  }

  if (invite.isSuccess) {
    return <InviteLink link={invite.data} email={invite.variables.email} onDone={onDone} />;
  }
  return (
    <form onSubmit={submit} className="mt-5 flex flex-col gap-5">
      <TextField
        label="Email"
        name="email"
        type="email"
        placeholder="name@company.com"
        autoComplete="off"
        required
      />
      <fieldset>
        <legend className="mb-1.5 font-medium">Role</legend>
        <div className="flex flex-col gap-2">
          {roles.map((role) => (
            <label
              key={roleKey(role)}
              className="flex cursor-pointer items-start gap-3 rounded-xl border border-line p-3 transition-colors hover:bg-hover has-checked:border-accent"
            >
              <input
                type="radio"
                name="role"
                value={roleKey(role)}
                defaultChecked={roleKey(role) === 'member'}
                className="mt-0.5 size-4 shrink-0 accent-accent"
              />
              <span>
                <span className="flex items-center gap-1.5 font-medium">
                  <RoleLabel access={role} />
                </span>
                <span className="mt-0.5 block text-[13px] text-muted">{roleAbout(role)}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <FormError error={invite.error} />
      <DialogButtons>
        <Button look="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" isBusy={invite.isPending}>
          {invite.isPending ? 'Creating link…' : 'Create invite link'}
        </Button>
      </DialogButtons>
    </form>
  );
}

function InviteLink({ link, email, onDone }: { link: string; email: string; onDone: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [isCopied, setIsCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setIsCopied(true);
    } catch {
      // The browser said no. Select the link, so they can copy it themselves.
      box.current?.querySelector('input')?.select();
    }
  }

  return (
    <div className="mt-2 flex flex-col gap-5">
      <p className="leading-relaxed text-pretty text-muted">
        Driftline does not send emails yet, so send this link to{' '}
        <span className="font-medium wrap-anywhere text-ink">{email}</span> yourself. It works once,
        only for that address, and for 7 days.
      </p>
      <div ref={box} className="flex items-end gap-2">
        <TextField
          label="Invite link"
          value={link}
          onFocus={(event) => event.target.select()}
          className="flex-1"
          readOnly
        />
        <Button onClick={() => void copy()} className="h-10 w-26" autoFocus>
          {isCopied ? <CheckIcon size={16} aria-hidden /> : <CopyIcon size={16} aria-hidden />}
          {isCopied ? 'Copied' : 'Copy'}
        </Button>
        {/* Tells screen readers, because they do not notice that the button changed. */}
        <span role="status" className="sr-only">
          {isCopied && 'Link copied'}
        </span>
      </div>
      <div className="flex items-center justify-between gap-4">
        <p className="text-[13px] text-muted">You cannot see this link again.</p>
        <Button look="quiet" onClick={onDone}>
          Done
        </Button>
      </div>
    </div>
  );
}
