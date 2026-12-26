import { useMemo } from 'react';
import { forecastTasks, type Forecast, type Task } from '@driftline/shared';
import { formatShortDay } from './days';
import { useToday } from './use-today';

/** When each open task will be finished. The same calculation as in the API, but made
    here, so it is right at once while you change something. */
export function useForecasts(tasks: Task[]) {
  const today = useToday();
  return useMemo(() => forecastTasks(tasks, today), [tasks, today]);
}

/** "3 days late". Working days, like everywhere in the forecast. */
export function lateText(days: number) {
  return `${days} ${days === 1 ? 'day' : 'days'} late`;
}

/** One sentence that says why a task cannot be finished earlier. */
export function reasonOf(task: Task, forecast: Forecast, tasks: Task[]) {
  const blocker = tasks.find((other) => other.id === forecast.heldUpBy);
  if (blocker) return `It waits for #${blocker.number} ${blocker.title}.`;
  switch (forecast.problem) {
    case 'said-late':
      return `It is expected to be finished on ${formatShortDay(forecast.finishOn)}.`;
    case 'overdue':
      return `It was due on ${formatShortDay(task.dueOn!)} and is not finished.`;
    case 'not-started':
      return `It should have started on ${formatShortDay(task.startOn!)}.`;
    case null:
      return task.dueOn
        ? `It is planned until ${formatShortDay(task.dueOn)}.`
        : 'It is not finished, and has no due date.';
  }
}
