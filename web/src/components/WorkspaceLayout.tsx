import { Link, Outlet, useParams } from 'react-router';
import { useWorkspaces } from '../lib/queries';
import { useShell } from '../lib/shell';
import { LiveProvider } from './LiveProvider';
import { TopBar } from './TopBar';
import { buttonStyle } from './ui/Button';
import { LoadError } from './ui/Messages';

// Wraps every page of one workspace and hands it to them (see useWorkspace).
export function WorkspaceLayout() {
  const shell = useShell();
  const { slug } = useParams();
  // The address has the readable slug. Your own list says which id it is.
  const workspaces = useWorkspaces();

  if (workspaces.isPending) {
    return (
      <>
        <TopBar />
        <p role="status" className="p-10 text-muted">
          Loading workspace…
        </p>
      </>
    );
  }
  // An error while refreshing is no reason to hide a workspace we already have.
  if (!workspaces.data) {
    return (
      <>
        <TopBar />
        <LoadError error={workspaces.error} onRetry={() => void workspaces.refetch()} />
      </>
    );
  }

  const workspace = workspaces.data.find((item) => item.slug === slug);
  if (!workspace) return <WorkspaceNotFound />;
  // The key starts the forms fresh when you switch to another workspace.
  return (
    <LiveProvider key={workspace.id} workspace={workspace}>
      <Outlet context={{ ...shell, workspace }} />
    </LiveProvider>
  );
}

function WorkspaceNotFound() {
  return (
    <>
      <title>Workspace not found | Driftline</title>
      <TopBar />
      <div className="m-auto max-w-sm px-5 py-20 text-center">
        <h1 className="heading text-2xl">Workspace not found</h1>
        <p className="mt-2 mb-6 leading-relaxed text-pretty text-muted">
          It may have been deleted, or you may not be a member.
        </p>
        <Link to="/" className={buttonStyle({ look: 'quiet' })}>
          Your workspaces
        </Link>
      </div>
    </>
  );
}
