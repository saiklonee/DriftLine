import { wouldMakeCircle, type Link } from './dependencies.js';
import type { RiskTask } from './risk.js';
import type { Plan, PlannedTask } from './schemas/suggestion.js';
import { addWorkdays, nextWorkday } from './workdays.js';

// Turns "this takes 3 days and waits for that" into dates. The AI only says how long
// things take. It is not asked to calculate, because this code always gets it right.

export type PlannedDates = { startOn: string; dueOn: string };

/**
 * Each task starts on the working day after the last thing it waits for. A task with a
 * fixed day keeps that day, even when it does not fit: the risk engine then shows that
 * it will be late, instead of the plan hiding it.
 */
export function planDates({ startOn, tasks }: Plan): Map<string, PlannedDates> {
  const byKey = new Map(tasks.map((task) => [task.key, task]));
  const dates = new Map<string, PlannedDates>();

  // This ends, because a plan with a circle is refused before (see hasCircle).
  function datesOf(task: PlannedTask): PlannedDates {
    const known = dates.get(task.key);
    if (known) return known;

    let start = addWorkdays(startOn, 0);
    for (const key of task.waitsFor) {
      const blocker = byKey.get(key);
      if (!blocker) continue; // It was removed from the plan.
      const ready = nextWorkday(datesOf(blocker).dueOn);
      if (ready > start) start = ready;
    }
    const result = task.fixedOn
      ? { startOn: addWorkdays(task.fixedOn, 1 - task.days), dueOn: task.fixedOn }
      : { startOn: start, dueOn: addWorkdays(start, task.days - 1) };
    // Going back from a weekend can end after it began: keep the order of the two.
    if (result.startOn > result.dueOn) result.startOn = result.dueOn;
    dates.set(task.key, result);
    return result;
  }

  for (const task of tasks) datesOf(task);
  return dates;
}

export function hasCircle({ tasks }: Plan): boolean {
  const links: Link[] = [];
  for (const task of tasks) {
    for (const key of task.waitsFor) {
      const link = { taskId: task.key, dependsOnId: key };
      if (wouldMakeCircle(links, link)) return true;
      links.push(link);
    }
  }
  return false;
}

/** The plan as tasks for the risk engine, which finds the ones that will not be in time. */
export function toRiskTasks(plan: Plan): RiskTask[] {
  const dates = planDates(plan);
  return plan.tasks.map((task) => ({
    id: task.key,
    status: 'todo',
    expectedOn: null,
    waitsFor: task.waitsFor,
    ...dates.get(task.key)!,
  }));
}
