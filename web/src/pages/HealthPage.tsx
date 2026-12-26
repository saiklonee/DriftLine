import { WarningIcon } from '@phosphor-icons/react';
import { Link } from 'react-router';
import {
  findCauses,
  forecastProject,
  type Cause,
  type Forecast,
  type Project,
  type Task,
} from '@driftline/shared';
import { Timeline } from '../components/health/Timeline';
import { Chip } from '../components/ui/Chip';
import { LoadError } from '../components/ui/Messages';
import { formatDay, formatShortDay } from '../lib/days';
import { useTasks } from '../lib/queries';
import { lateText, reasonOf, useForecasts } from '../lib/risk';
import { useProject, useWorkspace } from '../lib/shell';

/** Will this project be finished in time, and if not, why? */
export function HealthPage() {
  const project = useProject();
  const tasks = useTasks(useWorkspace().id, project.id);
  if (tasks.isPending) return <LoadingHealth />;
  if (!tasks.data) return <LoadError error={tasks.error} onRetry={() => void tasks.refetch()} />;
  return <Health project={project} tasks={tasks.data} />;
}

function Health({ project, tasks }: { project: Project; tasks: Task[] }) {
  const forecasts = useForecasts(tasks);
  if (forecasts.size === 0) {
    return (
      <div className="mx-auto max-w-sm py-16 text-center">
        <h2 className="heading text-lg">
          {tasks.length === 0 ? 'Nothing to forecast yet' : 'Everything is done'}
        </h2>
        <p className="mt-2 leading-relaxed text-pretty text-muted">
          {tasks.length === 0
            ? 'Add tasks with a start and a due date, and say which one waits for which. Then you see here what will be late, and why.'
            : 'There is no open task left that could be late.'}
        </p>
      </div>
    );
  }

  const causes = findCauses(forecasts);
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const undated = [...forecasts.keys()].filter((id) => !byId.get(id)!.dueOn).length;

  return (
    <div className="mt-8">
      <Answer project={project} forecasts={forecasts} />
      {undated > 0 && (
        <p className="mt-2 max-w-prose text-pretty text-muted">
          {undated === 1 ? '1 open task has' : `${undated} open tasks have`} no due date, so the
          forecast cannot say whether {undated === 1 ? 'it is' : 'they are'} late.
        </p>
      )}

      {causes.length > 0 && (
        <section className="mt-9">
          <h3 className="heading text-lg">
            {causes.length === 1 ? 'Where the delay begins' : 'Where the delays begin'}
          </h3>
          <ul className="mt-3 divide-y divide-line border-y border-line">
            {causes.map((cause) => (
              <CauseItem key={cause.taskId} cause={cause} byId={byId} forecasts={forecasts} />
            ))}
          </ul>
        </section>
      )}

      <section className="mt-9">
        <h3 className="heading text-lg">Open tasks over time</h3>
        <p className="mt-1 mb-4 text-pretty text-muted">
          Delays are counted in working days, Monday to Friday.
        </p>
        <Timeline tasks={tasks} forecasts={forecasts} projectDueOn={project.dueOn} />
      </section>
    </div>
  );
}

/** The one sentence that people open this page for. */
function Answer({ project, forecasts }: { project: Project; forecasts: Map<string, Forecast> }) {
  const { finishOn, daysLate } = forecastProject(forecasts, project.dueOn);
  const lateTasks = [...forecasts.values()].filter((forecast) => forecast.daysLate > 0).length;
  const finish = formatDay(finishOn!);

  if (daysLate > 0) {
    return (
      <>
        <h2 className="heading flex max-w-2xl items-start gap-3 text-2xl sm:text-3xl">
          <WarningIcon size={30} weight="fill" className="mt-0.5 shrink-0 text-late" aria-hidden />
          This project will be {lateText(daysLate)}
        </h2>
        <p className="mt-3 max-w-prose leading-relaxed text-pretty">
          The last task will be finished on <Strong>{finish}</Strong>. The project is due on{' '}
          <Strong>{formatDay(project.dueOn!)}</Strong>.
        </p>
      </>
    );
  }
  return (
    <>
      <h2 className="heading text-2xl sm:text-3xl">
        {project.dueOn ? 'This project will be finished in time' : `Will be finished on ${finish}`}
      </h2>
      <p className="mt-3 max-w-prose leading-relaxed text-pretty">
        {project.dueOn ? (
          <>
            The last task will be finished on <Strong>{finish}</Strong>
            {finishOn === project.dueOn ? (
              ', the day the project is due.'
            ) : (
              <>
                . The project is due on <Strong>{formatDay(project.dueOn)}</Strong>.
              </>
            )}
          </>
        ) : (
          'This project has no due date, so there is nothing to compare this day with.'
        )}
        {lateTasks > 0 &&
          ` ${lateTasks === 1 ? '1 task is' : `${lateTasks} tasks are`} late, but ${project.dueOn ? 'there is enough room after that' : 'you see that below'}.`}
      </p>
    </>
  );
}

type CauseProps = {
  cause: Cause;
  byId: Map<string, Task>;
  forecasts: Map<string, Forecast>;
};

function CauseItem({ cause, byId, forecasts }: CauseProps) {
  const task = byId.get(cause.taskId)!;
  const forecast = forecasts.get(cause.taskId)!;
  return (
    <li className="flex flex-col gap-3 py-4 md:flex-row md:gap-8">
      <div className="min-w-0 md:flex-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <TaskLink task={task} className="font-medium" />
          {forecast.daysLate > 0 && <Chip tone="late">{lateText(forecast.daysLate)}</Chip>}
        </div>
        <p className="mt-1 leading-relaxed text-pretty text-muted">
          {reasonOf(task, forecast, [...byId.values()])}
        </p>
      </div>
      {cause.delays.length > 0 && (
        <div className="min-w-0 md:flex-1">
          <h4 className="text-[13px] text-muted">
            {cause.delays.length === 1 ? 'It delays 1 task' : `It delays ${cause.delays.length} tasks`}
          </h4>
          <ul className="mt-1.5 flex max-h-60 flex-col gap-1.5 overflow-y-auto">
            {cause.delays.map((id) => {
              const { daysLate, finishOn } = forecasts.get(id)!;
              return (
                <li key={id} className="flex items-baseline justify-between gap-4">
                  <TaskLink task={byId.get(id)!} />
                  <span className="shrink-0 text-[13px] text-muted tabular-nums">
                    {lateText(daysLate)}, on {formatShortDay(finishOn)}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </li>
  );
}

function TaskLink({ task, className = '' }: { task: Task; className?: string }) {
  return (
    <Link
      to={`?task=${task.number}`}
      className={`min-w-0 rounded underline-offset-3 wrap-anywhere hover:underline ${className}`}
    >
      <span className="mr-1.5 text-xs font-normal text-muted tabular-nums">#{task.number}</span>
      {task.title}
    </Link>
  );
}

function Strong({ children }: { children: string }) {
  return <strong className="font-semibold whitespace-nowrap">{children}</strong>;
}

function LoadingHealth() {
  return (
    <div role="status" className="mt-8">
      <span className="sr-only">Calculating the forecast</span>
      <div className="h-9 w-80 max-w-full animate-pulse rounded-lg bg-hover" />
      <div className="mt-4 h-4 w-64 animate-pulse rounded bg-hover" />
      <div className="mt-9 h-56 animate-pulse rounded-xl bg-hover" />
    </div>
  );
}
