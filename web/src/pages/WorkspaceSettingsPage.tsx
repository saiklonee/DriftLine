import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { can, type Workspace } from '@driftline/shared';
import { Button } from '../components/Button';
import { FormError, LoadError, Loading } from '../components/Messages';
import { TextField } from '../components/TextField';
import { deleteWorkspace, renameWorkspace } from '../lib/api';
import { queryKeys, useWorkspaces } from '../lib/queries';

export function WorkspaceSettingsPage() {
  const { slug } = useParams();
  // The address has the readable slug. Your own list says which id it is.
  const workspaces = useWorkspaces();
  if (workspaces.isPending) return <Loading what="settings" />;
  if (workspaces.isError) {
    return <LoadError error={workspaces.error} onRetry={() => void workspaces.refetch()} />;
  }

  const workspace = workspaces.data.find((item) => item.slug === slug);
  if (!workspace) {
    return (
      <>
        <title>Workspace not found | Driftline</title>
        <h1 className="text-2xl font-semibold tracking-tight">Workspace not found</h1>
        <p className="mt-2 text-muted">It may have been deleted, or you may not be a member.</p>
        <p className="mt-4">
          <Link to="/" className="text-accent underline">
            Your workspaces
          </Link>
        </p>
      </>
    );
  }

  return (
    <>
      <title>{`${workspace.name} settings | Driftline`}</title>
      <Link to="/" className="text-accent underline">
        Your workspaces
      </Link>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight wrap-anywhere">
        {workspace.name} settings
      </h1>
      {can(workspace.role, 'workspace.rename') ? (
        <RenameForm workspace={workspace} />
      ) : (
        <p className="mt-4 text-muted">Only owners and admins can change these settings.</p>
      )}
      {can(workspace.role, 'workspace.delete') && <DeleteForm workspace={workspace} />}
    </>
  );
}

function RenameForm({ workspace }: { workspace: Workspace }) {
  const [name, setName] = useState(workspace.name);
  const queryClient = useQueryClient();
  const rename = useMutation({
    mutationFn: (newName: string) => renameWorkspace(workspace.id, newName),
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.workspaces });
      setName(saved.name);
    },
  });
  const unchanged = name.trim() === '' || name.trim() === workspace.name;

  function submit(event: FormEvent) {
    event.preventDefault();
    rename.mutate(name);
  }

  return (
    <form onSubmit={submit} className="mt-6 flex max-w-md flex-col gap-3">
      <div className="flex items-end gap-2">
        <TextField
          label="Name"
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            rename.reset(); // hides the last "Saved" or error
          }}
          maxLength={80}
          autoComplete="off"
          required
        />
        <Button type="submit" disabled={rename.isPending || unchanged}>
          {rename.isPending ? 'Saving…' : 'Save'}
        </Button>
      </div>
      <p role="status" className="text-muted empty:hidden">
        {rename.isSuccess && 'Saved.'}
      </p>
      <FormError error={rename.error} />
    </form>
  );
}

function DeleteForm({ workspace }: { workspace: Workspace }) {
  const [confirmName, setConfirmName] = useState('');
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: () => deleteWorkspace(workspace.id, confirmName),
    onSuccess: async () => {
      // Leave first, so this page does not briefly say "not found".
      await navigate('/');
      await queryClient.invalidateQueries({ queryKey: queryKeys.workspaces });
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    remove.mutate();
  }

  return (
    <section className="mt-10 border-t border-line pt-6">
      <h2 className="text-lg font-semibold">Delete this workspace</h2>
      <p className="mt-1 max-w-prose text-muted">
        Everyone loses access right away, and you cannot undo this here.
      </p>
      <form onSubmit={submit} className="mt-4 flex max-w-md flex-col gap-3">
        <div className="flex items-end gap-2">
          <TextField
            label={`Type "${workspace.name}" to confirm`}
            value={confirmName}
            onChange={(event) => setConfirmName(event.target.value)}
            autoComplete="off"
            required
          />
          <Button
            type="submit"
            look="danger"
            disabled={remove.isPending || confirmName !== workspace.name}
          >
            {remove.isPending ? 'Deleting…' : 'Delete'}
          </Button>
        </div>
        <FormError error={remove.error} />
      </form>
    </section>
  );
}
