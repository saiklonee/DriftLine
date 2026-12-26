import { GithubLogoIcon } from '@phosphor-icons/react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { GithubConnection, Project, Workspace } from '@driftline/shared';
import { connectGithub, disconnectGithub } from '../lib/api';
import { queryKeys, useGithub } from '../lib/queries';
import { Button } from './ui/Button';
import { CopyField } from './ui/CopyField';
import { FormError } from './ui/Messages';

type Props = { workspace: Workspace; project: Project };

/** Connects a project with a repository. The other half is done on GitHub. */
export function GithubSetting({ workspace, project }: Props) {
  const github = useGithub(workspace.id, project.id);
  const queryClient = useQueryClient();
  const onSuccess = () =>
    queryClient.invalidateQueries({ queryKey: queryKeys.github(workspace.id) });
  const connect = useMutation({
    mutationFn: () => connectGithub(workspace.id, project.id),
    onSuccess,
  });
  const disconnect = useMutation({
    mutationFn: () => disconnectGithub(workspace.id, project.id),
    onSuccess,
  });

  if (github.isPending) {
    return (
      <div role="status" className="h-20 animate-pulse rounded-xl bg-hover">
        <span className="sr-only">Loading the connection</span>
      </div>
    );
  }
  if (!github.data) {
    return (
      <div className="flex flex-col items-start gap-3">
        <FormError error={github.error} />
        <Button look="quiet" onClick={() => void github.refetch()}>
          Try again
        </Button>
      </div>
    );
  }

  const { connection } = github.data;
  return (
    <div className="flex flex-col items-start gap-5">
      {!connection && (
        <p className="leading-relaxed text-pretty text-muted">
          Write <Reference /> in the title, the text or the branch of a pull request, and it appears
          at task 12. When it is merged, Driftline asks whether the task is done.
        </p>
      )}
      {connection && <Connected connection={connection} />}
      <FormError error={connect.error} onClose={connect.reset} />
      <FormError error={disconnect.error} onClose={disconnect.reset} />
      {connection ? (
        <Button look="quiet" isBusy={disconnect.isPending} onClick={() => disconnect.mutate()}>
          {disconnect.isPending ? 'Disconnecting…' : 'Disconnect'}
        </Button>
      ) : (
        <Button isBusy={connect.isPending} onClick={() => connect.mutate()}>
          <GithubLogoIcon size={17} weight="fill" aria-hidden />
          {connect.isPending ? 'Connecting…' : 'Connect GitHub'}
        </Button>
      )}
    </div>
  );
}

function Connected({ connection }: { connection: GithubConnection }) {
  const { repository, connectedBy, isWorking } = connection;
  if (!isWorking) {
    return (
      <p className="leading-relaxed text-pretty">
        This stopped working, because {connectedBy} made the connection and is not in the workspace
        any more. Disconnect it, then connect again.
      </p>
    );
  }
  if (!repository) return <Steps connection={connection} />;
  return (
    <>
      <div>
        <p role="status" className="font-medium wrap-anywhere">
          Connected to {repository}
        </p>
        <p className="mt-1 leading-relaxed text-pretty text-muted">
          By {connectedBy}. Write <Reference /> in a pull request, and it appears at task 12.
        </p>
      </div>
      <details className="w-full">
        <summary className="w-fit cursor-pointer text-muted transition-colors hover:text-ink">
          Address and secret
        </summary>
        <div className="mt-4 flex flex-col gap-4">
          <CopyField label="Payload URL" value={connection.address} />
          <CopyField label="Secret" value={connection.secret} />
        </div>
      </details>
    </>
  );
}

/** What to do on GitHub. The words in bold are the ones on its page. */
function Steps({ connection }: { connection: GithubConnection }) {
  return (
    <ol className="flex w-full list-decimal flex-col gap-4 pl-5 leading-relaxed text-pretty marker:text-muted">
      <li>
        On GitHub, open your repository, then <Strong>Settings</Strong>, <Strong>Webhooks</Strong>{' '}
        and <Strong>Add webhook</Strong>.
      </li>
      <li>
        Copy these two into the form.
        <div className="mt-3 flex flex-col gap-4">
          <CopyField label="Payload URL" value={connection.address} />
          <CopyField label="Secret" value={connection.secret} />
        </div>
      </li>
      <li>
        Under the events, choose <Strong>Let me select individual events</Strong>, and tick only{' '}
        <Strong>Pull requests</Strong>.
      </li>
      <li>
        Press <Strong>Add webhook</Strong>.
        <p role="status" className="mt-3 flex items-center gap-2.5 text-muted">
          <span aria-hidden className="size-2 shrink-0 animate-pulse rounded-full bg-accent" />
          Waiting for GitHub. This page changes by itself.
        </p>
      </li>
    </ol>
  );
}

function Strong({ children }: { children: string }) {
  return <strong className="font-semibold">{children}</strong>;
}

function Reference() {
  return <code className="rounded-md bg-hover px-1.5 py-0.5 text-[13px] text-ink">T-12</code>;
}
