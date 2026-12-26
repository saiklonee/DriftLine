import { expect, it } from 'vitest';
import { effectOf } from './effect.js';
import type { RiskTask } from './risk.js';

const TODAY = '2027-01-04'; // a Monday

function task(id: string, startOn: string, dueOn: string, waitsFor: string[] = []): RiskTask {
  return { id, status: 'todo', startOn, dueOn, expectedOn: null, waitsFor };
}
const tasks = [
  task('auth', '2027-01-04', '2027-01-06'),
  task('test', '2027-01-07', '2027-01-08', ['auth']),
  task('launch', '2027-01-11', '2027-01-11', ['test']),
  task('party', '2027-01-29', '2027-01-29'),
];

it('says which tasks move, and when the project is finished', () => {
  expect(effectOf(tasks.slice(0, 3), 'auth', { expectedOn: '2027-01-11' }, TODAY)).toEqual({
    movedTaskIds: ['test', 'launch'],
    finishBefore: '2027-01-11',
    finishAfter: '2027-01-14',
  });
});

it('sees when there is enough room after the delay', () => {
  const effect = effectOf(tasks, 'auth', { expectedOn: '2027-01-11' }, TODAY);
  expect(effect.finishAfter).toBe(effect.finishBefore);
  expect(effect.movedTaskIds).not.toContain('party');
});

it('works for a new link as well', () => {
  const effect = effectOf(tasks, 'auth', { waitsFor: ['party'] }, TODAY);
  expect(effect.movedTaskIds).toEqual(['test', 'launch']);
});
