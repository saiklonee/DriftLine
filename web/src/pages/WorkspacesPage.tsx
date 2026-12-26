import { PlusIcon } from '@phosphor-icons/react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router';
import type { Workspace } from '@driftline/shared';
import { Folder } from '../components/Folder';
import { TopBar } from '../components/TopBar';
import { Button } from '../components/ui/Button';
import { FormError, LoadError } from '../components/ui/Messages';
import { WorkspaceTile } from '../components/WorkspaceTile';
import { createExample } from '../lib/api';
import { queryKeys, useWorkspaces } from '../lib/queries';
import { useShell } from '../lib/shell';

export function WorkspacesPage() {
  const { openCreate } = useShell();
  const workspaces = useWorkspaces();

  return (
    <>
      <title>Your workspaces | Driftline</title>
      <TopBar />
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-5 py-8 md:px-10 md:py-10">
        <div className="flex min-h-9 items-center justify-between gap-3">
          <h1 className="heading text-2xl">Your workspaces</h1>
          {workspaces.data && workspaces.data.length > 0 && (
            <Button onClick={openCreate}>
              <PlusIcon size={16} weight="bold" aria-hidden />
              <span>
                New <span className="max-sm:sr-only">workspace</span>
              </span>
            </Button>
          )}
        </div>
        {workspaces.isPending && <LoadingFolders />}
        {workspaces.isError && (
          <LoadError error={workspaces.error} onRetry={() => void workspaces.refetch()} />
        )}
        {workspaces.data?.length === 0 && <NoWorkspaces onCreate={openCreate} />}
        {workspaces.data && workspaces.data.length > 0 && <Folders workspaces={workspaces.data} />}
      </div>
    </>
  );
}

const gridStyle =
  '-mx-3 mt-6 grid grid-cols-[repeat(auto-fill,minmax(min(100%,10rem),1fr))] gap-2 md:grid-cols-[repeat(auto-fill,minmax(13rem,1fr))]';

function Folders({ workspaces }: { workspaces: Workspace[] }) {
  // CreateWorkspaceDialog says which one was just made.
  const { state } = useLocation() as { state: { newId?: string } | null };
  return (
    <ul className={gridStyle}>
      {workspaces.map((workspace) => (
        <li key={workspace.id}>
          <WorkspaceTile workspace={workspace} isNew={workspace.id === state?.newId} />
        </li>
      ))}
    </ul>
  );
}

function LoadingFolders() {
  return (
    <div role="status" className={gridStyle}>
      <span className="sr-only">Loading workspaces</span>
      {[1, 2, 3].map((number) => (
        <div key={number} className="animate-pulse p-5 pt-6">
          <div className="mx-auto aspect-[200/150] w-full max-w-48 rounded-2xl bg-hover" />
          <div className="mx-auto mt-5 h-4 w-24 rounded bg-hover" />
        </div>
      ))}
    </div>
  );
}

function NoWorkspaces({ onCreate }: { onCreate: () => void }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const example = useMutation({
    mutationFn: createExample,
    onSuccess: async ({ slug }) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.workspaces });
      // The chat, because that is where a delay is found.
      await navigate(`/w/${slug}/p/online-shop/chat`);
    },
  });
  return (
    <div className="m-auto flex max-w-sm flex-col items-center py-12 text-center">
      <div className="mb-8 w-44">
        <Folder name="" color="#6f7789" />
      </div>
      <h2 className="heading text-lg">Start with a workspace</h2>
      <p className="mt-2 mb-6 leading-relaxed text-pretty text-muted">
        You are not in a workspace yet. Create one for your team, and everything you plan will live
        inside it.
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <Button size="large" onClick={onCreate} disabled={example.isPending}>
          Create workspace
        </Button>
        <Button
          size="large"
          look="quiet"
          isBusy={example.isPending}
          onClick={() => example.mutate()}
        >
          {example.isPending ? 'Preparing…' : 'Try an example'}
        </Button>
      </div>
      <div className="mt-4">
        <FormError error={example.error} onClose={example.reset} />
      </div>
    </div>
  );
}
