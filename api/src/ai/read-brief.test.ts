import { hasCircle, planSchema } from '@driftline/shared';
import { expect, it } from 'vitest';
import { toPlan } from './read-brief.js';

const people = [
  { userId: 'mia', name: 'Mia', jobTitle: 'Designer' },
  { userId: 'leo', name: 'Leo', jobTitle: null },
];
const entry = { title: 'Draw it', owner: null, days: 2, waits_for: [], fixed_day: null };

it('turns places in the list into keys, and numbers into people', () => {
  const answer = {
    tasks: [
      { ...entry, owner: 1 },
      { ...entry, title: 'Launch', owner: 2, waits_for: [1], fixed_day: '2027-01-14' },
    ],
  };
  expect(toPlan(answer, people, '2027-01-04')).toEqual({
    startOn: '2027-01-04',
    tasks: [
      { key: '1', title: 'Draw it', assigneeId: 'mia', days: 2, fixedOn: null, waitsFor: [] },
      { key: '2', title: 'Launch', assigneeId: 'leo', days: 2, fixedOn: '2027-01-14', waitsFor: ['1'] },
    ],
  });
});

it('repairs an answer that makes no sense, so it is always a possible plan', () => {
  const tasks = [
    { ...entry, owner: 7, days: 0, waits_for: [2, 1, 99, 2] },
    { ...entry, title: ' ' },
    { ...entry, title: 'x'.repeat(500), owner: -1, days: 9999.7, waits_for: [2, 1], fixed_day: 'soon' },
    { ...entry, waits_for: [3] },
    ...Array.from({ length: 60 }, () => ({ ...entry, waits_for: [1, 4] })),
  ];
  const plan = toPlan({ tasks }, people, '2027-01-04');
  expect(planSchema.parse(plan)).toEqual(plan);
  expect(hasCircle(plan)).toBe(false);
  expect(plan.tasks).toHaveLength(30);
  expect(plan.tasks[0]).toMatchObject({ assigneeId: null, days: 1, waitsFor: [] });
  expect(plan.tasks[1]).toMatchObject({ key: '3', assigneeId: null, days: 60, fixedOn: null, waitsFor: ['1'] });
});
