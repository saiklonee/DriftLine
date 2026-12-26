import type { Task } from '@driftline/shared';

/** The parts of a task that the weekly summary compares. */
export type TaskState = Pick<Task, 'status' | 'dueOn' | 'expectedOn'>;

/** One row of the audit log about a task. `before` has only the fields that changed. */
export type TaskEntry = { action: string; before: unknown; createdAt: Date };

/**
 * How a task was at an earlier moment. It starts with the task as it is now, and undoes
 * every change since then, the newest one first. Null means that it did not exist yet.
 */
export function rewind(now: TaskState, newestFirst: TaskEntry[], moment: Date): TaskState | null {
  let state = now;
  for (const { action, before, createdAt } of newestFirst) {
    if (createdAt < moment) break;
    if (action === 'task.created') return null;
    state = { ...state, ...(before as Partial<TaskState>) };
  }
  const { status, dueOn, expectedOn } = state;
  return { status, dueOn, expectedOn };
}

/** The day on which people thought it would be finished. */
export function finishOf({ expectedOn, dueOn }: TaskState) {
  return expectedOn ?? dueOn;
}
