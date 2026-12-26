import { PlusIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { can } from '@driftline/shared';
import { CreateProjectDialog } from '../components/CreateProjectDialog';
import { ProjectTile } from '../components/ProjectTile';
import { WorkspaceBar } from '../components/WorkspaceBar';
import { Button } from '../components/ui/Button';
import { LoadError } from '../components/ui/Messages';
import { useProjects, useRisk } from '../lib/queries';
import { useWorkspace } from '../lib/shell';

/** The home of a workspace: its projects. */
export function ProjectsPage() {
  const workspace = useWorkspace();
  const projects = useProjects(workspace.id);
  const risks = useRisk(workspace.id).data?.projects;
  const [isCreating, setIsCreating] = useState(false);
  const mayCreate = can(workspace.role, 'projects.manage');
  const hasProjects = projects.data !== undefined && projects.data.length > 0;

  return (
    <>
      <title>{`${workspace.name} projects | Driftline`}</title>
      <WorkspaceBar />
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-5 py-8 md:px-10 md:py-10">
        <div className="flex min-h-9 items-center justify-between gap-3">
          <h1 className="heading text-2xl">Projects</h1>
          {mayCreate && hasProjects && (
            <Button onClick={() => setIsCreating(true)}>
              <PlusIcon size={16} weight="bold" aria-hidden />
              New project
            </Button>
          )}
        </div>

        {projects.isPending && <LoadingProjects />}
        {projects.isError && !projects.data && (
          <LoadError error={projects.error} onRetry={() => void projects.refetch()} />
        )}
        {projects.data?.length === 0 && (
          <NoProjects onCreate={mayCreate ? () => setIsCreating(true) : undefined} />
        )}
        {hasProjects && (
          <ul className={gridStyle}>
            {projects.data.map((project) => (
              <li key={project.id}>
                <ProjectTile
                  project={project}
                  address={`/w/${workspace.slug}/p/${project.slug}`}
                  daysLate={risks?.find((risk) => risk.projectId === project.id)?.daysLate ?? 0}
                />
              </li>
            ))}
          </ul>
        )}
      </div>
      <CreateProjectDialog workspace={workspace} open={isCreating} onOpenChange={setIsCreating} />
    </>
  );
}

const gridStyle =
  'mt-6 grid grid-cols-[repeat(auto-fill,minmax(min(100%,10rem),1fr))] gap-4 md:grid-cols-[repeat(auto-fill,minmax(14rem,1fr))]';

function LoadingProjects() {
  return (
    <div role="status" className={gridStyle}>
      <span className="sr-only">Loading projects</span>
      {[1, 2, 3].map((number) => (
        <div key={number} className="h-44 animate-pulse rounded-xl bg-hover" />
      ))}
    </div>
  );
}

/** `onCreate` is missing for people who may not create projects. */
function NoProjects({ onCreate }: { onCreate?: () => void }) {
  return (
    <div className="m-auto flex max-w-sm flex-col items-center py-12 text-center">
      <div aria-hidden className="mb-8 -rotate-3 drop-shadow-[0_6px_14px_rgb(0_0_0/0.18)]">
        <div className="paper relative h-40 w-32 rounded-xl [--fold:30px]">
          <span className="absolute top-0 right-0 size-(--fold) rounded-bl-lg bg-[#6f7789]" />
        </div>
      </div>
      <h2 className="heading text-lg">No projects yet</h2>
      <p className="mt-2 mb-6 leading-relaxed text-pretty text-muted">
        {onCreate
          ? 'A project holds the plan for one goal, such as a launch or a new website.'
          : 'An owner or admin of this workspace can create the first one.'}
      </p>
      {onCreate && (
        <Button size="large" onClick={onCreate}>
          Create project
        </Button>
      )}
    </div>
  );
}
