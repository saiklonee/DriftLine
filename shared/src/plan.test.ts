import { describe, expect, it } from 'vitest';
import { hasCircle, planDates, toRiskTasks } from './plan.js';
import { forecastTasks } from './risk.js';
import type { PlannedTask } from './schemas/suggestion.js';

// 4 January 2027 is a Monday.
const MONDAY = '2027-01-04';

function task(key: string, days: number, waitsFor: string[] = [], fixedOn: string | null = null) {
  return { key, title: key, assigneeId: null, days, waitsFor, fixedOn } satisfies PlannedTask;
}
const datesOf = (tasks: PlannedTask[], startOn = MONDAY) =>
  Object.fromEntries(planDates({ startOn, tasks }));

describe('planDates', () => {
  it('starts free tasks on the first day', () => {
    expect(datesOf([task('a', 1), task('b', 3)])).toEqual({
      a: { startOn: '2027-01-04', dueOn: '2027-01-04' },
      b: { startOn: '2027-01-04', dueOn: '2027-01-06' },
    });
  });

  it('starts after the last thing it waits for, whatever the order in the list', () => {
    const plan = [task('launch', 1, ['text', 'print']), task('print', 2, ['text']), task('text', 2)];
    expect(datesOf(plan)).toEqual({
      text: { startOn: '2027-01-04', dueOn: '2027-01-05' },
      print: { startOn: '2027-01-06', dueOn: '2027-01-07' },
      launch: { startOn: '2027-01-08', dueOn: '2027-01-08' },
    });
  });

  it('skips weekends, also when the first day is one', () => {
    const friday = datesOf([task('a', 1), task('b', 2, ['a'])], '2027-01-08');
    expect(friday.b).toEqual({ startOn: '2027-01-11', dueOn: '2027-01-12' });
    expect(datesOf([task('a', 1)], '2027-01-09').a!.startOn).toBe('2027-01-11');
  });

  it('counts back from a fixed day', () => {
    expect(datesOf([task('launch', 3, [], '2027-01-12')]).launch).toEqual({
      startOn: '2027-01-08',
      dueOn: '2027-01-12',
    });
  });

  it('never starts after the fixed day, also on a weekend', () => {
    for (const day of ['2027-01-09', '2027-01-10']) {
      const { startOn, dueOn } = datesOf([task('party', 1, [], day)]).party!;
      expect(startOn <= dueOn).toBe(true);
    }
  });

  it('ignores a link to a task that was removed', () => {
    expect(datesOf([task('b', 1, ['gone'])]).b!.startOn).toBe(MONDAY);
  });
});

it('keeps a fixed day that does not fit, so the forecast shows the delay', () => {
  const tasks = [task('build', 5), task('launch', 1, ['build'], '2027-01-06')];
  const forecast = forecastTasks(toRiskTasks({ startOn: MONDAY, tasks }), MONDAY);
  expect(forecast.get('launch')).toMatchObject({ daysLate: 3, heldUpBy: 'build' });
});

it('finds circles', () => {
  const circle = [task('a', 1, ['c']), task('b', 1, ['a']), task('c', 1, ['b'])];
  expect(hasCircle({ startOn: MONDAY, tasks: circle })).toBe(true);
  expect(hasCircle({ startOn: MONDAY, tasks: [task('a', 1, ['a'])] })).toBe(true);
  expect(hasCircle({ startOn: MONDAY, tasks: circle.slice(1) })).toBe(false);
});
