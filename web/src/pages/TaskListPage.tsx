import { ListPlusIcon } from '@phosphor-icons/react';
import { useMemo } from 'react';
import { Link } from 'react-router';
import type { Forecast, Member, Task, TaskStatus } from '@driftline/shared';
import { AddTask } from '../components/tasks/AddTask';
import { StatusIcon } from '../components/tasks/StatusIcon';
import { TaskFacts } from '../components/tasks/TaskFacts';
import { Button, buttonStyle } from '../components/ui/Button';
import { FormError, LoadError } from '../components/ui/Messages';
import { cn } from '../lib/cn';
import { useMembers, useTasks } from '../lib/queries';
import { useForecasts } from '../lib/risk';
import { useProject, useWorkspace } from '../lib/shell';
import { blockersOf, statuses, statusName, useTaskActions } from '../lib/tasks';
import { useShown } from '../lib/use-shown';

/** The tasks of a project below each other. */
export function TaskListPage() {
  const workspace = useWorkspace();
  const project = useProject();
  const tasks = useTasks(workspace.id, project.id);
  const { move, error, clearError } = useTaskActions();

  if (tasks.isPending) return <LoadingTasks />;
  if (!tasks.data) return <LoadError error={tasks.error} onRetry={() => void tasks.refetch()} />;

  // Done goes to the top of its column, so the last thing you finished is easy to find.
  const toggle = (task: Task) =>
    move(task, { status: task.status === 'done' ? 'todo' : 'done', afterId: null });

  return (
    <div className="mt-6">
      <div className="flex gap-2">
        <AddTask status="todo" className="min-w-0 flex-1" />
        {workspace.isAiEnabled && (
          <Link
            to={`/w/${workspace.slug}/p/${project.slug}/plan`}
            aria-label="Plan from a brief"
            className={buttonStyle({ look: 'quiet', className: 'h-10' })}
          >
            <ListPlusIcon size={18} aria-hidden />
            <span className="max-sm:hidden">Plan from a brief</span>
          </Link>
        )}
      </div>
      {error && (
        <div className="mt-3">
          <FormError error={error} onClose={clearError} />
        </div>
      )}
      {tasks.data.length === 0 && (
        <div className="mx-auto max-w-sm py-16 text-center">
          <h2 className="heading text-lg">No tasks yet</h2>
          <p className="mt-2 leading-relaxed text-pretty text-muted">
            Type the first one above and press Enter. You can add people, dates and what it waits
            for afterwards.{workspace.isAiEnabled && ' Or paste a brief, and get a plan to correct.'}
          </p>
        </div>
      )}
      {statuses.map((status) => (
        <Section key={status} status={status} allTasks={tasks.data} onToggle={toggle} />
      ))}
    </div>
  );
}

type SectionProps = { status: TaskStatus; allTasks: Task[]; onToggle: (task: Task) => void };

function Section({ status, allTasks, onToggle }: SectionProps) {
  const tasks = allTasks.filter((task) => task.status === status);
  const forecasts = useForecasts(allTasks);
  const { shown, hiddenCount, showMore } = useShown(tasks);
  const members = useMembers(useWorkspace().id).data;
  const byId = useMemo(
    () => new Map(members?.map((member) => [member.userId, member])),
    [members],
  );
  if (tasks.length === 0) return null;

  return (
    <section className="mt-7">
      <h2 className="flex items-center gap-2 text-[13px] font-medium">
        {statusName[status]}
        <span className="font-normal text-muted">{tasks.length}</span>
      </h2>
      <ul className="mt-2 divide-y divide-line border-y border-line">
        {shown.map((task) => (
          <Row
            key={task.id}
            task={task}
            blockers={blockersOf(task, allTasks)}
            forecast={forecasts.get(task.id)}
            assignee={byId.get(task.assigneeId ?? '')}
            onToggle={() => onToggle(task)}
          />
        ))}
      </ul>
      {hiddenCount > 0 && (
        <Button look="ghost" onClick={showMore} className="mt-2">
          Show more ({hiddenCount})
        </Button>
      )}
    </section>
  );
}

type RowProps = {
  task: Task;
  blockers: Task[];
  forecast?: Forecast;
  assignee?: Member;
  onToggle: () => void;
};

function Row({ task, blockers, forecast, assignee, onToggle }: RowProps) {
  const isDone = task.status === 'done';
  return (
    <li className="group relative flex min-h-12 items-center gap-1 transition-colors hover:bg-hover">
      <button
        type="button"
        onClick={onToggle}
        aria-label={isDone ? `Open "${task.title}" again` : `Finish "${task.title}"`}
        className="relative z-1 flex size-10 shrink-0 items-center justify-center rounded-lg transition-transform hover:scale-110"
      >
        <StatusIcon status={task.status} size={20} />
      </button>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1 py-2.5 pr-3">
        <span className="flex min-w-0 flex-[1_1_12rem]">
          <Link
            to={`?task=${task.number}`}
            // The ::after covers the whole row, so you can click anywhere on it.
            className={cn(
              'truncate after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-accent',
              isDone && 'text-muted',
            )}
          >
            {task.title}
          </Link>
        </span>
        <TaskFacts task={task} blockers={blockers} forecast={forecast} assignee={assignee} />
      </div>
    </li>
  );
}

function LoadingTasks() {
  return (
    <div role="status" className="mt-6">
      <span className="sr-only">Loading tasks</span>
      <div className="h-10 animate-pulse rounded-[10px] bg-hover" />
      <div className="mt-9 divide-y divide-line border-y border-line">
        {[1, 2, 3, 4, 5].map((number) => (
          <div key={number} className="flex h-12 animate-pulse items-center gap-3 px-2.5">
            <div className="size-5 rounded-full bg-hover" />
            <div className="h-3.5 w-64 max-w-[60%] rounded bg-hover" />
          </div>
        ))}
      </div>
    </div>
  );
}
