import { describe, expect, it } from 'vitest';
import { checkAnswer, mostLikely, type Answer, type Chat, type ChatTask } from './find-delays.js';

// The checks of the answer, without any AI. 4 January 2027 is a Monday.
const TODAY = '2027-01-04';

function task(number: number, title: string, dueOn: string | null = null): ChatTask {
  return { id: `task-${number}`, number, title, status: 'todo', assigneeId: null, dueOn, expectedOn: null };
}
const chat: Chat = {
  oldMessages: [],
  newMessages: [
    { id: 'm1', authorId: 'mia', authorName: 'Mia', body: 'Auth will be 3 days late, sorry!', day: TODAY },
    { id: 'm2', authorId: 'leo', authorName: 'Leo', body: 'Tests wait for auth', day: TODAY },
  ],
  tasks: [
    task(1, 'Auth', '2027-01-07'),
    task(2, 'Tests', '2027-01-12'),
    task(3, 'Old one', '2026-12-30'),
    task(4, 'No date'),
    { ...task(5, 'Late already', '2027-01-07'), expectedOn: '2027-01-11' },
  ],
  links: [],
  names: new Map(),
};

type Entry = Answer['found'][number];
const delay: Entry = {
  message: 1,
  quote: '3 days late',
  task: 1,
  kind: 'delay',
  certainty: 'sure',
  days_late: 3,
  more_days: null,
  until: null,
  waits_for: null,
};
const blocker: Entry = {
  ...delay,
  message: 2,
  quote: 'Tests wait for auth',
  task: 2,
  kind: 'blocker',
  days_late: null,
  waits_for: 1,
};
const check = (...found: Entry[]) => checkAnswer({ found }, chat, TODAY);
const dayOf = (entry: Partial<Entry>) => {
  const proposal = check({ ...delay, days_late: null, ...entry })[0]?.proposal;
  return proposal?.kind === 'delay' ? proposal.expectedOn : null;
};

describe('a good answer', () => {
  it('becomes a suggestion with real ids', () => {
    expect(check(delay, blocker)).toEqual([
      {
        messageId: 'm1',
        taskId: 'task-1',
        quote: '3 days late',
        proposal: { kind: 'delay', expectedOn: '2027-01-12' },
      },
      {
        messageId: 'm2',
        taskId: 'task-2',
        quote: 'Tests wait for auth',
        proposal: { kind: 'blocker', waitsFor: 'task-1' },
      },
    ]);
  });
});

describe('the new day', () => {
  it('counts "days late" from the due day, in working days', () => {
    expect(dayOf({ days_late: 1 })).toBe('2027-01-08');
    expect(dayOf({ days_late: 5 })).toBe('2027-01-14');
  });

  it('counts "more days" from what is expected now', () => {
    expect(dayOf({ more_days: 2 })).toBe('2027-01-11');
    expect(dayOf({ task: 5, more_days: 2 })).toBe('2027-01-13');
  });

  it('counts from the day of the message when the task was due before, or has no date', () => {
    expect(dayOf({ task: 3, more_days: 2 })).toBe('2027-01-06');
    expect(dayOf({ task: 4, more_days: 2 })).toBe('2027-01-06');
    expect(dayOf({ task: 4, days_late: 2 })).toBe('2027-01-06');
  });

  it('takes a day that was named', () => {
    expect(dayOf({ until: 'Wednesday 2027-01-13' })).toBe('2027-01-13');
  });

  it.each([
    ['a day that is not a day', { until: 'Thursday' }],
    ['a weekday that is not on that day', { until: 'Monday 2027-01-13' }],
    ['30 February', { until: 'Tuesday 2027-02-30' }],
    ['a day in the past', { task: 3, until: 'Thursday 2026-12-31' }],
    ['a day before the due day, so nothing is late', { until: 'Wednesday 2027-01-06' }],
    ['the day that is expected already', { task: 5, until: 'Monday 2027-01-11' }],
    ['a day in many years', { until: 'Thursday 2099-01-01' }],
    ['no day at all', {}],
    ['two answers at once', { days_late: 3, until: 'Wednesday 2027-01-13' }],
    ['zero days', { days_late: 0 }],
    ['minus two days', { days_late: -2 }],
    ['half a day', { days_late: 0.5 }],
    ['a million days', { more_days: 1_000_000 }],
  ])('is refused: %s', (_name, entry) => {
    expect(dayOf(entry)).toBeNull();
  });
});

describe('an answer that is not sure, or not about this chat', () => {
  it.each<[string, Partial<Entry>]>([
    ['a delay that is only possible', { certainty: 'maybe' }],
    ['a delay that is over', { certainty: 'over' }],
    ['words that nobody wrote', { quote: '4 days late' }],
    ['no words at all', { quote: '  ' }],
    ['words from another message', { quote: 'Tests wait' }],
    ['a message that does not exist', { message: 3 }],
    ['message 0', { message: 0 }],
    ['a task that does not exist', { task: 99 }],
  ])('is thrown away: %s', (_name, entry) => {
    expect(check({ ...delay, ...entry })).toEqual([]);
  });

  it('keeps one entry when the same thing is said twice', () => {
    expect(check(delay, { ...delay, days_late: 5 })).toHaveLength(1);
  });
});

describe('a blocker', () => {
  it.each([
    ['is a task that does not exist', { waits_for: 99 }],
    ['is missing', { waits_for: null }],
    ['is the task itself', { waits_for: 2 }],
  ])('is thrown away when it %s', (_name, entry) => {
    expect(check({ ...blocker, ...entry })).toEqual([]);
  });

  it('is thrown away when the link is there already, or would make a circle', () => {
    const withLink = (taskId: string, dependsOnId: string) =>
      checkAnswer({ found: [blocker] }, { ...chat, links: [{ taskId, dependsOnId }] }, TODAY);
    expect(withLink('task-2', 'task-1')).toEqual([]);
    expect(withLink('task-1', 'task-2')).toEqual([]);
  });

  it('cannot make a circle together with another one from the same answer', () => {
    const other = { ...blocker, task: 1, waits_for: 2 };
    expect(check(blocker, other)).toHaveLength(1);
  });
});

it('chooses the tasks that the messages are about when there are very many', () => {
  const many = Array.from({ length: 200 }, (_, index) => task(index + 1, `Something ${index + 1}`));
  many[150] = task(151, 'Write the auth texts');
  many[160] = { ...task(161, 'Other work'), assigneeId: 'mia' };
  const chosen = mostLikely({ ...chat, tasks: many });
  expect(chosen).toHaveLength(80);
  expect(chosen.slice(0, 2).map((item) => item.number)).toEqual([151, 161]);
});
