import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { MAX_ROLE_NAME, powerSchema, type CustomRole, type Power } from '@driftline/shared';
import { saveRole } from '../lib/api';
import { queryKeys } from '../lib/queries';
import { powerText } from '../lib/roles';
import { useWorkspace } from '../lib/shell';
import { Button } from './ui/Button';
import { Dialog } from './ui/Dialog';
import { DialogButtons } from './ui/DialogButtons';
import { FormError } from './ui/Messages';
import { TextField } from './ui/TextField';

type Props = {
  /** Null for a new one. */
  role: CustomRole | null;
  onClose: () => void;
};

export function RoleDialog({ role, onClose }: Props) {
  const workspace = useWorkspace();
  const queryClient = useQueryClient();
  const [name, setName] = useState(role?.name ?? '');
  const [powers, setPowers] = useState<Power[]>(role?.powers ?? []);
  const save = useMutation({
    mutationFn: () => saveRole(workspace.id, { name, powers }, role?.id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.workspaces });
      onClose();
    },
  });

  function toggle(power: Power) {
    setPowers(powers.includes(power) ? powers.filter((item) => item !== power) : [...powers, power]);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate();
  }

  return (
    <Dialog
      open
      onOpenChange={onClose}
      title={role ? `Change ${role.name}` : 'New role'}
      description={
        role
          ? 'Everyone who has this role gets the change right away.'
          : 'People with this role can do what a member can, and also what you switch on here.'
      }
    >
      <form onSubmit={submit} className="mt-5 flex flex-col gap-5">
        <TextField
          label="Name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={MAX_ROLE_NAME}
          placeholder="Team lead"
          autoComplete="off"
          required
        />
        <fieldset>
          <legend className="mb-1.5 font-medium">What they may do</legend>
          <div className="divide-y divide-line rounded-xl border border-line">
            {powerSchema.options.map((power) => (
              <label
                key={power}
                className="flex cursor-pointer items-start gap-3 px-3.5 py-3 transition-colors first:rounded-t-xl last:rounded-b-xl hover:bg-hover"
              >
                <input
                  type="checkbox"
                  checked={powers.includes(power)}
                  onChange={() => toggle(power)}
                  className="mt-0.5 size-4 shrink-0 accent-accent"
                />
                <span>
                  <span className="block font-medium">{powerText[power].name}</span>
                  <span className="mt-0.5 block text-[13px] text-pretty text-muted">
                    {powerText[power].about}
                  </span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <FormError error={save.error} />
        <DialogButtons>
          <Button look="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" isBusy={save.isPending}>
            {save.isPending ? 'Saving…' : role ? 'Save' : 'Create role'}
          </Button>
        </DialogButtons>
      </form>
    </Dialog>
  );
}
