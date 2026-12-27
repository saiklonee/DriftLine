import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { FormEvent } from 'react';
import type { Folder } from '@driftline/shared';
import { createFolder, deleteFolder, renameFolder } from '../../lib/api';
import { queryKeys } from '../../lib/queries';
import { useProject, useWorkspace } from '../../lib/shell';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { FormError } from '../ui/Messages';
import { TextField } from '../ui/TextField';

type NameProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Without it, a new folder is made. */
  folder?: Folder;
  onSaved?: (folder: Folder) => void;
};

/** Makes a folder, or renames one. */
export function FolderNameDialog({ open, onOpenChange, folder, onSaved }: NameProps) {
  const workspace = useWorkspace();
  const project = useProject();
  const queryClient = useQueryClient();
  const save = useMutation({
    mutationFn: async (name: string): Promise<Folder> => {
      if (!folder) return createFolder(workspace.id, project.id, name);
      await renameFolder(workspace.id, folder.id, name);
      return { ...folder, name };
    },
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.documents(workspace.id) });
      onOpenChange(false);
      onSaved?.(saved);
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    save.mutate(String(new FormData(event.currentTarget).get('name')).trim());
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(isOpen) => {
        if (!isOpen) save.reset();
        onOpenChange(isOpen);
      }}
      title={folder ? 'Rename folder' : 'New folder'}
      description={folder ? undefined : 'For example "Design", "Contracts" or "Meetings".'}
    >
      <form onSubmit={submit} className="mt-6 flex flex-col gap-4">
        <TextField
          label="Name"
          name="name"
          defaultValue={folder?.name}
          maxLength={60}
          pattern=".*\S.*"
          title="Enter a name"
          required
          autoFocus
        />
        <FormError error={save.error} />
        <div className="flex justify-end gap-2">
          <Button look="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" isBusy={save.isPending}>
            {save.isPending ? 'Saving…' : folder ? 'Save' : 'Make folder'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

type DeleteProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  folder: Folder;
  count: number;
  onDeleted: () => void;
};

/** Only the folder goes. What is in it moves to the top of Docs. */
export function DeleteFolderDialog({ open, onOpenChange, folder, count, onDeleted }: DeleteProps) {
  const workspace = useWorkspace();
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: () => deleteFolder(workspace.id, folder.id),
    onSuccess: async () => {
      onDeleted();
      await queryClient.invalidateQueries({ queryKey: queryKeys.documents(workspace.id) });
    },
  });
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Delete the folder "${folder.name}"?`}
      description={
        count === 0
          ? 'It is empty.'
          : `Nothing in it is deleted: its ${count === 1 ? 'document moves' : `${count} documents move`} to the top of Docs.`
      }
    >
      <div className="mt-6 flex flex-col gap-3">
        <FormError error={remove.error} />
        <div className="flex justify-end gap-2">
          <Button look="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button look="danger" isBusy={remove.isPending} onClick={() => remove.mutate()}>
            {remove.isPending ? 'Deleting…' : 'Delete folder'}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
