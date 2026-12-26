import { useEffect, type ReactNode } from 'react';
import { Link, Outlet, useOutletContext, useParams } from 'react-router';
import { readChat } from '../lib/api';
import { useLive } from '../lib/live';
import { useProjects } from '../lib/queries';
import { useWorkspace } from '../lib/shell';
import { WorkspaceBar } from './WorkspaceBar';
import { buttonStyle } from './ui/Button';
import { LoadError } from './ui/Messages';

// Wraps every page of one project and hands it to them (see useProject).
export function ProjectLayout() {
  const context = useOutletContext<object>();
  const workspace = useWorkspace();
  const { projectSlug } = useParams();
  const projects = useProjects(workspace.id);

  if (projects.isPending) {
    return (
      <>
        <WorkspaceBar />
        <p role="status" className="p-10 text-muted">
          Loading project…
        </p>
      </>
    );
  }
  // An error while refreshing is no reason to hide a project we already have.
  if (!projects.data) {
    return (
      <>
        <WorkspaceBar />
        <LoadError error={projects.error} onRetry={() => void projects.refetch()} />
      </>
    );
  }

  const project = projects.data.find((item) => item.slug === projectSlug);
  if (!project) return <ProjectNotFound address={`/w/${workspace.slug}`} />;
  // The key starts the forms fresh when you switch to another project.
  return (
    <ShowsProject key={project.id} projectId={project.id}>
      <Outlet context={{ ...context, project }} />
    </ShowsProject>
  );
}

/** Lets the others in the workspace see which project you are looking at. */
function ShowsProject({ projectId, children }: { projectId: string; children: ReactNode }) {
  const { showProject } = useLive();
  useEffect(() => {
    showProject(projectId);
    return () => showProject(null);
  }, [showProject, projectId]);

  // Messages can be left unread by the AI, for example when it was down. This is the
  // moment to catch up. If it fails, the page that lists the suggestions says so.
  const { id: workspaceId, isAiEnabled } = useWorkspace();
  useEffect(() => {
    if (isAiEnabled) readChat(workspaceId, projectId).catch(() => {});
  }, [workspaceId, isAiEnabled, projectId]);
  return children;
}

function ProjectNotFound({ address }: { address: string }) {
  return (
    <>
      <title>Project not found | Driftline</title>
      <WorkspaceBar />
      <div className="m-auto max-w-sm px-5 py-20 text-center">
        <h1 className="heading text-2xl">Project not found</h1>
        <p className="mt-2 mb-6 leading-relaxed text-pretty text-muted">
          It may have been deleted, or the link may be wrong.
        </p>
        <Link to={address} className={buttonStyle({ look: 'quiet' })}>
          All projects
        </Link>
      </div>
    </>
  );
}
