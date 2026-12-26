import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import type { Workspace } from '@driftline/shared';
import { Button } from '../components/Button';
import { FormError, LoadError, Loading } from '../components/Messages';
import { TextField } from '../components/TextField';
import { createWorkspace } from '../lib/api';
import { roleNames } from '../lib/role-names';
import { queryKeys, useWorkspaces } from '../lib/queries';

export function WorkspacesPage() {
  const workspaces = useWorkspaces();

  return (
    <>
      <title>Your workspaces | Driftline</title>
      <h1 className="text-2xl font-semibold tracking-tight">Your workspaces</h1>

      {workspaces.isPending && <Loading what="workspaces" />}
      {workspaces.isError && (
        <LoadError error={workspaces.error} onRetry={() => void workspaces.refetch()} />
      )}
      {workspaces.isSuccess && (
        <>
          {workspaces.data.length === 0 ? (
            <p className="mt-4 text-muted">
              You are not in a workspace yet. Create one for your team to get started.
            </p>
          ) : (
            <WorkspaceList workspaces={workspaces.data} />
          )}
          <NewWorkspaceForm />
        </>
      )}
    </>
  );
}

function WorkspaceList({ workspaces }: { workspaces: Workspace[] }) {
  return (
    <ul className="-mx-2 mt-4 divide-y divide-line border-y border-line">
      {workspaces.map((workspace) => (
        <li key={workspace.id}>
          <Link
            to={`/w/${workspace.slug}/settings`}
            className="flex min-h-12 items-center justify-between gap-4 px-2 hover:bg-surface"
          >
            <span className="min-w-0 truncate font-medium">{workspace.name}</span>
            <span className="text-muted">{roleNames[workspace.role]}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function NewWorkspaceForm() {
  const [name, setName] = useState('');
  const queryClient = useQueryClient();
  const create = useMutation({
    mutationFn: createWorkspace,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.workspaces });
      setName('');
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    create.mutate(name);
  }

  return (
    <form onSubmit={submit} className="mt-8 flex max-w-md flex-col gap-3">
      <div className="flex items-end gap-2">
        <TextField
          label="New workspace"
          placeholder="Team or company name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={80}
          autoComplete="off"
          required
        />
        <Button type="submit" disabled={create.isPending || name.trim() === ''}>
          {create.isPending ? 'Creating…' : 'Create'}
        </Button>
      </div>
      <FormError error={create.error} />
    </form>
  );
}
