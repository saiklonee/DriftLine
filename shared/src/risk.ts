import type { Task } from './schemas/task.js';
import { addWorkdays, nextWorkday, workdaysBetween } from './workdays.js';

// The risk engine: when will each task really be finished, and why? It only calculates.
// The same tasks and the same day always give the same answer, so it is easy to test,
// and the API and the browser can both use it. No AI is involved, now or later.

export type RiskTask = Pick<
  Task,
  'id' | 'status' | 'startOn' | 'dueOn' | 'expectedOn' | 'waitsFor'
>;

export type Forecast = {
  startOn: string;
  finishOn: string;
  /** Working days after the due date. 0 when it is in time or has no due date. */
  daysLate: number;
  /** The task that decides when this one can be finished. Null when nothing holds it up. */
  heldUpBy: string | null;
  /** What is wrong with the task itself. Null when it only waits, or is fine. */
  problem: 'said-late' | 'overdue' | 'not-started' | null;
};

/**
 * Looks at every task that is not done. The rules:
 *
 * 1. Nothing can be finished in the past. An open task is finished today at the earliest.
 * 2. If someone wrote down when it will be finished, we believe them.
 * 3. A task that has not started yet still needs all its working days.
 * 4. A task goes on the working day after the last thing it waits for is finished. When
 *    the plan already has both on the same day, the same day is fine.
 */
export function forecastTasks(tasks: RiskTask[], today: string): Map<string, Forecast> {
  const open = new Map(
    tasks.filter((task) => task.status !== 'done').map((task) => [task.id, task]),
  );
  const forecasts = new Map<string, Forecast>();

  // A task needs the answers of everything it waits for, so it asks for those first.
  // This ends, because the API refuses links that would make a circle.
  function forecast(task: RiskTask): Forecast {
    const known = forecasts.get(task.id);
    if (known) return known;

    const alone = withoutWaiting(task, today);
    let readyOn = '';
    let heldUpBy: string | null = null;
    for (const id of task.waitsFor) {
      const blocker = open.get(id);
      if (!blocker) continue; // It is done, so it holds up nothing.
      const { finishOn } = forecast(blocker);
      const plannedOn = task.startOn ?? task.dueOn;
      const isSameDayPlanned = plannedOn !== null && plannedOn === blocker.dueOn;
      const ready = isSameDayPlanned ? finishOn : nextWorkday(finishOn);
      if (ready > readyOn) [readyOn, heldUpBy] = [ready, id];
    }

    // Work that is going on, or has a promised day, can be finished as soon as the
    // waiting is over. Everything else can only start then.
    const canOnlyStart = !alone.isFinishKnown;
    const isHeldUp = readyOn > (canOnlyStart ? alone.startOn : alone.finishOn);
    let { startOn, finishOn } = alone;
    if (isHeldUp) {
      finishOn = canOnlyStart ? addWorkdays(readyOn, lengthOf(task) - 1) : readyOn;
      if (canOnlyStart) startOn = readyOn;
    }

    const isLate = task.dueOn !== null && finishOn > task.dueOn;
    const result: Forecast = {
      startOn,
      finishOn,
      // Due on Friday and finished on Sunday is late too, although it is 0 working days.
      daysLate: isLate ? Math.max(1, workdaysBetween(task.dueOn!, finishOn)) : 0,
      heldUpBy: isHeldUp ? heldUpBy : null,
      problem: isHeldUp ? null : problemOf(task, today, isLate),
    };
    forecasts.set(task.id, result);
    return result;
  }

  for (const task of open.values()) forecast(task);
  return forecasts;
}

/** Start and finish of a task if it did not have to wait for anything. */
function withoutWaiting(task: RiskTask, today: string) {
  const notInThePast = (day: string | null) =>
    day !== null && day >= today ? day : addWorkdays(today, 0);

  if (task.status === 'in_progress' || task.expectedOn) {
    const finishOn = notInThePast(task.expectedOn ?? task.dueOn);
    const startOn = task.startOn && task.startOn < finishOn ? task.startOn : finishOn;
    return { startOn, finishOn, isFinishKnown: true };
  }
  const startOn = notInThePast(task.startOn ?? task.dueOn);
  const isAsPlanned = task.dueOn !== null && startOn === (task.startOn ?? task.dueOn);
  const finishOn = isAsPlanned ? task.dueOn! : addWorkdays(startOn, lengthOf(task) - 1);
  return { startOn, finishOn, isFinishKnown: false };
}

/** The planned working days. Without both dates we only know that it is at least one. */
function lengthOf({ startOn, dueOn }: RiskTask) {
  if (!startOn || !dueOn) return 1;
  return Math.max(1, workdaysBetween(startOn, dueOn) + 1);
}

function problemOf(task: RiskTask, today: string, isLate: boolean): Forecast['problem'] {
  if (task.expectedOn && task.expectedOn >= today) return isLate ? 'said-late' : null;
  if (task.dueOn && task.dueOn < today) return 'overdue';
  if (task.status === 'todo' && task.startOn && task.startOn < today) return 'not-started';
  return null;
}

/** When the last open task is finished, compared with the project's own due date. */
export function forecastProject(forecasts: Map<string, Forecast>, dueOn: string | null) {
  let finishOn: string | null = null;
  let lastTaskId: string | null = null;
  for (const [id, forecast] of forecasts) {
    if (finishOn === null || forecast.finishOn > finishOn) {
      [finishOn, lastTaskId] = [forecast.finishOn, id];
    }
  }
  const isLate = finishOn !== null && dueOn !== null && finishOn > dueOn;
  const daysLate = isLate ? Math.max(1, workdaysBetween(dueOn!, finishOn!)) : 0;
  return { finishOn, lastTaskId, daysLate };
}

/** Follows "is held up by" to the task where the delay begins. */
export function rootOf(forecasts: Map<string, Forecast>, id: string): string {
  let current = id;
  for (;;) {
    const next = forecasts.get(current)?.heldUpBy;
    if (!next) return current;
    current = next;
  }
}

export type Cause = {
  taskId: string;
  /** The other tasks that are late because of it. */
  delays: string[];
};

/** Every late task belongs to exactly one cause. The one that delays the most comes first. */
export function findCauses(forecasts: Map<string, Forecast>): Cause[] {
  const causes = new Map<string, string[]>();
  for (const [id, { daysLate }] of forecasts) {
    if (daysLate === 0) continue;
    const root = rootOf(forecasts, id);
    const delays = causes.get(root) ?? [];
    if (id !== root) delays.push(id);
    causes.set(root, delays);
  }
  return [...causes]
    .map(([taskId, delays]) => ({ taskId, delays }))
    .toSorted((one, other) => other.delays.length - one.delays.length);
}
