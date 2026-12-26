import { describe, expect, it } from 'vitest';
import {
  findCauses,
  forecastProject,
  forecastTasks,
  type RiskTask,
} from './risk.js';

// January 2027: the 4th is a Monday, the 8th a Friday. "Today" is Wednesday the 6th.
const TODAY = '2027-01-06';
const jan = (day: number) => `2027-01-${String(day).padStart(2, '0')}`;

function task(id: string, values: Partial<RiskTask> = {}): RiskTask {
  return {
    id,
    status: 'todo',
    startOn: null,
    dueOn: null,
    expectedOn: null,
    waitsFor: [],
    ...values,
  };
}

/** The forecast of the last task. */
function last(...tasks: RiskTask[]) {
  return forecastTasks(tasks, TODAY).get(tasks.at(-1)!.id);
}

describe('a task on its own', () => {
  it('is fine while its dates are ahead', () => {
    expect(last(task('a', { startOn: jan(7), dueOn: jan(12) }))).toEqual({
      startOn: jan(7),
      finishOn: jan(12),
      daysLate: 0,
      heldUpBy: null,
      problem: null,
    });
  });

  it('needs all its days when it has not started in time', () => {
    // Planned from Monday to Wednesday, which is 3 days. It is Wednesday now.
    const forecast = last(task('a', { startOn: jan(4), dueOn: jan(6) }));
    expect(forecast).toMatchObject({ finishOn: jan(8), daysLate: 2, problem: 'not-started' });
  });

  it('is finished today at the earliest once its due date has passed', () => {
    const forecast = last(task('a', { status: 'in_progress', dueOn: jan(4) }));
    expect(forecast).toMatchObject({ finishOn: TODAY, daysLate: 2, problem: 'overdue' });
  });

  it('is on time when it is going on and its due date is ahead', () => {
    const working = task('a', { status: 'in_progress', startOn: jan(1), dueOn: jan(7) });
    expect(last(working)).toMatchObject({ startOn: jan(1), finishOn: jan(7), daysLate: 0 });
  });

  it('is as late as someone says', () => {
    const forecast = last(task('a', { startOn: jan(4), dueOn: jan(8), expectedOn: jan(13) }));
    expect(forecast).toMatchObject({ finishOn: jan(13), daysLate: 3, problem: 'said-late' });
  });

  it('is not finished on a promised day that has passed', () => {
    const forecast = last(task('a', { dueOn: jan(4), expectedOn: jan(5) }));
    expect(forecast).toMatchObject({ finishOn: TODAY, daysLate: 2, problem: 'overdue' });
  });

  it('may be planned on a weekend', () => {
    const sunday = { startOn: jan(9), dueOn: jan(10) };
    expect(last(task('a', sunday))).toMatchObject({ finishOn: jan(10), daysLate: 0 });
    const late = last(task('a', { dueOn: jan(8), expectedOn: jan(10) }));
    expect(late).toMatchObject({ finishOn: jan(10), daysLate: 1 });
  });

  it('is never late without a due date', () => {
    expect(last(task('a', { startOn: jan(4) }))).toMatchObject({ finishOn: TODAY, daysLate: 0 });
  });

  it('has no forecast when it is done', () => {
    expect(last(task('a', { status: 'done', dueOn: jan(4) }))).toBeUndefined();
  });
});

describe('a task that waits', () => {
  it('moves by the same number of days as the one it waits for', () => {
    // The story on the start page: 3 days late, over a weekend.
    const tasks = [
      task('pay', { startOn: jan(6), dueOn: jan(8), expectedOn: jan(13) }),
      task('test', { startOn: jan(11), dueOn: jan(12), waitsFor: ['pay'] }),
      task('launch', { startOn: jan(13), dueOn: jan(13), waitsFor: ['test'] }),
    ];
    const forecasts = forecastTasks(tasks, TODAY);
    expect(forecasts.get('test')).toMatchObject({
      startOn: jan(14),
      finishOn: jan(15),
      daysLate: 3,
      heldUpBy: 'pay',
      problem: null,
    });
    expect(forecasts.get('launch')).toMatchObject({ finishOn: jan(18), daysLate: 3 });
    expect(findCauses(forecasts)).toEqual([{ taskId: 'pay', delays: ['test', 'launch'] }]);
    expect(forecastProject(forecasts, jan(13))).toEqual({
      finishOn: jan(18),
      lastTaskId: 'launch',
      daysLate: 3,
    });
  });

  it('is not late when there was enough room in between', () => {
    const late = task('a', { dueOn: jan(7), expectedOn: jan(11) });
    const waiting = task('b', { startOn: jan(12), dueOn: jan(14), waitsFor: ['a'] });
    expect(last(late, waiting)).toMatchObject({ finishOn: jan(14), daysLate: 0, heldUpBy: null });
  });

  it('follows the slowest of the tasks it waits for', () => {
    const slow = task('slow', { dueOn: jan(7), expectedOn: jan(14) });
    const slower = task('slower', { dueOn: jan(7), expectedOn: jan(15) });
    const waiting = task('c', { startOn: jan(8), dueOn: jan(8), waitsFor: ['slower', 'slow'] });
    expect(last(slow, slower, waiting)).toMatchObject({ heldUpBy: 'slower', finishOn: jan(18) });
  });

  it('can be planned on the day when the other one is finished', () => {
    const first = task('a', { startOn: jan(7), dueOn: jan(8) });
    expect(last(first, task('b', { dueOn: jan(8), waitsFor: ['a'] }))).toMatchObject({
      finishOn: jan(8),
      daysLate: 0,
    });
  });

  it('is late when the plan itself cannot work', () => {
    const first = task('a', { dueOn: jan(14) });
    const forecasts = forecastTasks([first, task('b', { dueOn: jan(12), waitsFor: ['a'] })], TODAY);
    expect(forecasts.get('b')).toMatchObject({ finishOn: jan(15), daysLate: 3, heldUpBy: 'a' });
    expect(findCauses(forecasts)).toEqual([{ taskId: 'a', delays: ['b'] }]);
  });

  it('is held up by a task without dates as well', () => {
    const forecast = last(task('a'), task('b', { dueOn: TODAY, waitsFor: ['a'] }));
    expect(forecast).toMatchObject({ finishOn: jan(7), daysLate: 1, heldUpBy: 'a' });
  });

  it('does not wait for something that is done or deleted', () => {
    const done = task('a', { status: 'done', dueOn: jan(20) });
    const waiting = task('b', { startOn: jan(7), dueOn: jan(8), waitsFor: ['a', 'deleted'] });
    expect(last(done, waiting)).toMatchObject({ finishOn: jan(8), daysLate: 0 });
  });

  it('cannot be finished before it, even when someone promised a day', () => {
    const slow = task('a', { dueOn: jan(14) });
    const promised = task('b', { dueOn: jan(8), expectedOn: jan(12), waitsFor: ['a'] });
    expect(last(slow, promised)).toMatchObject({ finishOn: jan(15), heldUpBy: 'a' });
  });
});

it('has nothing to say about a project without open tasks', () => {
  const forecasts = forecastTasks([task('a', { status: 'done' })], TODAY);
  expect(forecastProject(forecasts, jan(4))).toEqual({
    finishOn: null,
    lastTaskId: null,
    daysLate: 0,
  });
});

it('keeps its promises in 300 random plans', () => {
  // A small random generator with a fixed start, so a failure can be repeated.
  let seed = 7;
  const random = (below: number) => (seed = (seed * 48271) % 2147483647) % below;
  for (let plan = 0; plan < 300; plan += 1) {
    const tasks = Array.from({ length: 12 }, (_, index) => {
      const start = 1 + random(20);
      return task(String(index), {
        status: (['todo', 'todo', 'in_progress', 'done'] as const)[random(4)],
        startOn: random(4) ? jan(start) : null,
        dueOn: random(5) ? jan(start + random(8)) : null,
        expectedOn: random(4) ? null : jan(1 + random(28)),
        // Only earlier tasks, so there is no circle.
        waitsFor: Array.from({ length: index }, (_, other) => String(other)).filter(
          () => random(5) === 0,
        ),
      });
    });
    const forecasts = forecastTasks(tasks, TODAY);
    for (const item of tasks) {
      const forecast = forecasts.get(item.id);
      if (!forecast) continue;
      expect(forecast.finishOn >= TODAY).toBe(true);
      expect(forecast.finishOn >= forecast.startOn).toBe(true);
      for (const id of item.waitsFor) {
        const blocker = forecasts.get(id);
        if (blocker) expect(forecast.finishOn >= blocker.finishOn).toBe(true);
      }
    }
    // Every late task has one cause, and the order of the list does not matter.
    const late = [...forecasts].filter(([, { daysLate }]) => daysLate > 0).map(([id]) => id);
    const causes = findCauses(forecasts);
    const explained = new Set(causes.flatMap(({ taskId, delays }) => [taskId, ...delays]));
    for (const id of late) expect(explained.has(id)).toBe(true);
    const backwards = forecastTasks(tasks.toReversed(), TODAY);
    for (const [id, { finishOn }] of forecasts) expect(backwards.get(id)?.finishOn).toBe(finishOn);

    // Making one task later never makes another one earlier.
    const moved = tasks.map((item) =>
      item.id === '0' ? { ...item, expectedOn: '2027-02-26' } : item,
    );
    if (tasks[0]!.status === 'done') continue;
    const after = forecastTasks(moved, TODAY);
    for (const [id, { finishOn }] of forecasts) {
      if (id !== '0') expect(after.get(id)!.finishOn >= finishOn).toBe(true);
    }
  }
});

it('answers for a chain of 1,000 tasks', () => {
  const tasks = Array.from({ length: 1000 }, (_, index) =>
    task(String(index), { waitsFor: index === 0 ? [] : [String(index - 1)] }),
  ).toReversed();
  const forecasts = forecastTasks(tasks, TODAY);
  // One working day after the other.
  expect(forecasts.get('999')?.finishOn).toBe('2030-11-05');
});
