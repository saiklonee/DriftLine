import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import type { NewProject, Workspace } from '@driftline/shared';
import { createProject } from '../lib/api';
import { queryKeys } from '../lib/queries';
import { Button } from './ui/Button';
import { DayField } from './ui/DayField';
import { Dialog } from './ui/Dialog';
import { FormError } from './ui/Messages';
import { TextField } from './ui/TextField';

type Props = { workspace: Workspace; open: boolean; onOpenChange: (open: boolean) => void };

export function CreateProjectDialog({ workspace, open, onOpenChange }: Props) {
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="New project"
      description={`Everyone in ${workspace.name} will see it.`}
    >
      {/* The form unmounts with the dialog, so it is always empty when it opens. */}
      <CreateForm workspace={workspace} onCancel={() => onOpenChange(false)} />
    </Dialog>
  );
}

function CreateForm({ workspace, onCancel }: { workspace: Workspace; onCancel: () => void }) {
  const [name, setName] = useState('');
  const [dueOn, setDueOn] = useState('');
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const create = useMutation({
    mutationFn: (project: NewProject) => createProject(workspace.id, project),
    onSuccess: async (project) => {
      // Refresh the list first: the project's page looks itself up in it.
      await queryClient.invalidateQueries({ queryKey: queryKeys.projects(workspace.id) });
      await navigate(`/w/${workspace.slug}/p/${project.slug}`);
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    create.mutate({ name, dueOn: dueOn || null });
  }

  return (
    <form onSubmit={submit} className="mt-6 flex flex-col gap-5">
      <TextField
        label="Name"
        placeholder="Website, launch, move…"
        value={name}
        onChange={(event) => setName(event.target.value)}
        maxLength={80}
        autoComplete="off"
        required
      />
      <DayField
        label="Due date"
        hint="Optional. You can change it later."
        value={dueOn}
        onChange={(event) => setDueOn(event.target.value)}
      />
      <FormError error={create.error} />
      <div className="flex justify-end gap-2">
        <Button look="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" isBusy={create.isPending} disabled={name.trim() === ''}>
          {create.isPending ? 'Creating…' : 'Create project'}
        </Button>
      </div>
    </form>
  );
}
