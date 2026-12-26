import { forecastProject, forecastTasks, type RiskTask } from './risk.js';

export type Effect = {
  /** The other tasks that will be finished later because of the change. */
  movedTaskIds: string[];
  /** When the last task of the project is finished. Null when all tasks are done. */
  finishBefore: string | null;
  finishAfter: string | null;
};

/** What happens to the project if this one task changes? Nothing is saved for this. */
export function effectOf<T extends RiskTask>(
  tasks: T[],
  taskId: string,
  change: Partial<RiskTask>,
  today: string,
): Effect {
  const before = forecastTasks(tasks, today);
  const after = forecastTasks(
    tasks.map((task) => (task.id === taskId ? { ...task, ...change } : task)),
    today,
  );
  const movedTaskIds = [...after]
    .filter(([id, { finishOn }]) => id !== taskId && finishOn > before.get(id)!.finishOn)
    .map(([id]) => id);
  return {
    movedTaskIds,
    finishBefore: forecastProject(before, null).finishOn,
    finishAfter: forecastProject(after, null).finishOn,
  };
}
