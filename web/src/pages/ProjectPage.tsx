import { CalendarBlankIcon, GearSixIcon } from '@phosphor-icons/react';
import { Link } from 'react-router';
import { can } from '@driftline/shared';
import { ProjectIcon } from '../components/ProjectIcon';
import { WorkspaceBar } from '../components/WorkspaceBar';
import { buttonStyle } from '../components/ui/Button';
import { formatDay } from '../lib/days';
import { useProject, useWorkspace } from '../lib/shell';

export function ProjectPage() {
  const workspace = useWorkspace();
  const project = useProject();
  return (
    <>
      <title>{`${project.name} | Driftline`}</title>
      <WorkspaceBar path={[{ name: project.name }]} />
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-5 py-8 md:px-10 md:py-10">
        <div className="flex items-center gap-4">
          <ProjectIcon project={project} size="large" />
          <div className="min-w-0 flex-1">
            <h1 className="heading text-xl wrap-anywhere sm:text-2xl">{project.name}</h1>
            <p className="mt-1 flex items-center gap-1.5 text-muted">
              <CalendarBlankIcon size={16} aria-hidden />
              {project.dueOn ? `Due ${formatDay(project.dueOn)}` : 'No due date'}
            </p>
          </div>
          {can(workspace.role, 'projects.manage') && (
            <Link to="settings" className={buttonStyle({ look: 'quiet' })}>
              <GearSixIcon size={17} aria-hidden />
              <span className="max-sm:sr-only">Project settings</span>
            </Link>
          )}
        </div>
        <div className="m-auto max-w-sm py-16 text-center">
          <h2 className="heading text-lg">Nothing planned yet</h2>
          <p className="mt-2 leading-relaxed text-pretty text-muted">
            Tasks with people and dates will live here. That is the next part of Driftline to be
            built.
          </p>
        </div>
      </div>
    </>
  );
}
