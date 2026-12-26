import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { createWorkspace } from '../lib/api';
import { queryKeys } from '../lib/queries';
import { Folder } from './Folder';
import { Button } from './ui/Button';
import { Dialog } from './ui/Dialog';
import { FormError } from './ui/Messages';
import { TextField } from './ui/TextField';

type Props = { open: boolean; onOpenChange: (open: boolean) => void };

export function CreateWorkspaceDialog({ open, onOpenChange }: Props) {
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="New workspace"
      description="A private space for one team. Only its members can see what is inside."
    >
      {/* The form unmounts with the dialog, so it is always empty when it opens. */}
      <CreateForm onDone={() => onOpenChange(false)} />
    </Dialog>
  );
}

function CreateForm({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState('');
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const create = useMutation({
    mutationFn: createWorkspace,
    onSuccess: async (workspace) => {
      // Tell the list which folder is new before it arrives, so it can drop in.
      await navigate('/', { state: { newId: workspace.id } });
      await queryClient.invalidateQueries({ queryKey: queryKeys.workspaces });
      onDone();
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    create.mutate(name);
  }

  return (
    <form onSubmit={submit} className="mt-6 flex flex-col gap-5">
      <div className="flex items-center justify-center rounded-xl bg-hover py-7">
        <div className="w-32">
          {/* Grey for now: the colour comes from the id, which the API creates. */}
          <Folder name={name} color="#6f7789" />
        </div>
      </div>
      <TextField
        label="Name"
        placeholder="Your team or company"
        value={name}
        onChange={(event) => setName(event.target.value)}
        maxLength={80}
        autoComplete="off"
        autoFocus
        required
      />
      <FormError error={create.error} />
      <div className="flex justify-end gap-2">
        <Button look="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={create.isPending || name.trim() === ''}>
          {create.isPending ? 'Creating…' : 'Create workspace'}
        </Button>
      </div>
    </form>
  );
}
