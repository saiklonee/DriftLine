import { Link, Outlet, useOutletContext, useParams } from 'react-router';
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
  return <Outlet key={project.id} context={{ ...context, project }} />;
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
