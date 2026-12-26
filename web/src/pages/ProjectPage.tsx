import { CalendarBlankIcon, GearSixIcon } from '@phosphor-icons/react';
import { Link, Outlet, useLocation, useOutletContext, useSearchParams } from 'react-router';
import { can } from '@driftline/shared';
import { Avatar } from '../components/Avatar';
import { ProjectIcon } from '../components/ProjectIcon';
import { ProjectTabs } from '../components/ProjectTabs';
import { WorkspaceBar } from '../components/WorkspaceBar';
import { TaskPanel } from '../components/tasks/TaskPanel';
import { buttonStyle } from '../components/ui/Button';
import { Chip } from '../components/ui/Chip';
import { hasUnread } from '../lib/chat';
import { cn } from '../lib/cn';
import { formatDay } from '../lib/days';
import { useMembers, useRisk } from '../lib/queries';
import { lateText } from '../lib/risk';
import { useProject, useWorkspace } from '../lib/shell';

/** The top of a project. Below it is the list, the board, its health, the documents or the chat. */
export function ProjectPage() {
  const context = useOutletContext();
  const workspace = useWorkspace();
  const project = useProject();
  const address = `/w/${workspace.slug}/p/${project.slug}`;
  // The list and the health page grow, and the page scrolls. The board and the chat fill
  // the screen, and scroll inside.
  const fillsScreen = /\/(board|chat)$/.test(useLocation().pathname);
  const risk = useRisk(workspace.id).data?.projects.find((item) => item.projectId === project.id);

  const manager = useMembers(workspace.id).data?.find(
    (member) => member.userId === project.managerId,
  );

  const [search, setSearch] = useSearchParams();
  const taskNumber = Number(search.get('task')) || null;

  return (
    <>
      <title>{`${project.name} | Driftline`}</title>
      <WorkspaceBar path={[{ name: project.name }]} />
      <div
        className={cn(
          'mx-auto flex w-full max-w-6xl flex-1 flex-col px-5 pt-5 md:px-10 md:pt-7',
          fillsScreen ? 'min-h-0' : 'pb-10',
        )}
      >
        <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-4">
          <div className="flex min-w-0 flex-1 items-center gap-4 max-sm:basis-full">
            <ProjectIcon project={project} size="large" />
            <div className="min-w-0 flex-1">
              <h1 className="heading line-clamp-2 text-xl wrap-anywhere sm:text-2xl">
                {project.name}
              </h1>
              <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-muted">
                <span className="flex items-center gap-1.5">
                  <CalendarBlankIcon size={16} aria-hidden />
                  {project.dueOn ? `Due ${formatDay(project.dueOn)}` : 'No due date'}
                </span>
                {project.taskCount > 0 && (
                  <span>
                    {project.doneCount} of {project.taskCount} done
                  </span>
                )}
                {risk && risk.daysLate > 0 && (
                  <Link to={`${address}/health`} className="rounded-lg hover:brightness-110">
                    <Chip tone="late">{lateText(risk.daysLate)}</Chip>
                  </Link>
                )}
                {manager && (
                  <span className="flex min-w-0 items-center gap-1.5">
                    <Avatar name={manager.name} image={manager.image} className="size-5 text-[8px]" />
                    <span className="truncate">Managed by {manager.name}</span>
                  </span>
                )}
              </p>
            </div>
            {can(workspace, 'projects.manage') && (
              <Link
                to={`${address}/settings`}
                aria-label="Project settings"
                title="Project settings"
                className={buttonStyle({ look: 'ghost', size: 'icon' })}
              >
                <GearSixIcon size={18} aria-hidden />
              </Link>
            )}
          </div>
          <ProjectTabs
            address={address}
            hasUnread={hasUnread(project.id, project.lastMessageAt)}
          />
        </div>
        <Outlet context={context} />
      </div>
      <TaskPanel number={taskNumber} onClose={() => setSearch({})} />
    </>
  );
}
