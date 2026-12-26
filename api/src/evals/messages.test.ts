import { describe, expect, it } from 'vitest';
import { checkAnswer, withWeekday, type Answer } from '../ai/find-delays.js';
import { chatWith, messages, toExpected, today } from './messages.js';
import { scoreOf } from './score.js';

describe('the 100 messages', () => {
  it('are 100, and 30 of them are kept back', () => {
    expect(messages).toHaveLength(100);
    expect(messages.filter((message) => message.forFinal)).toHaveLength(30);
    expect(new Set(messages.map((message) => message.said)).size).toBe(100);
  });

  // If our own check threw away a right answer, the AI would be blamed for it.
  it('have answers that our own check lets through', () => {
    for (const message of messages) {
      const answer: Answer = {
        found: message.expect.map((entry) => ({
          message: 1,
          quote: message.said,
          task: entry.task,
          kind: 'day' in entry ? 'delay' : 'blocker',
          certainty: 'sure',
          days_late: null,
          more_days: null,
          until: 'day' in entry ? withWeekday(entry.day) : null,
          waits_for: 'waitsFor' in entry ? entry.waitsFor : null,
        })),
      };
      const found = checkAnswer(answer, chatWith(message), today).map(toExpected);
      expect(found, message.said).toEqual(message.expect);
    }
  });
});

describe('the score', () => {
  const login = { task: 1, day: '2027-01-12' };

  it('counts what is right, wrong and missed', () => {
    expect(scoreOf([login], [login])).toMatchObject({ right: 1, wrong: 0, missed: 0 });
    expect(scoreOf([login], [])).toMatchObject({ right: 0, wrong: 0, missed: 1 });
    expect(scoreOf([], [login])).toMatchObject({ right: 0, wrong: 1, missed: 0, rightTaskOnly: 0 });
    expect(scoreOf([], [])).toEqual({ right: 0, wrong: 0, missed: 0, rightTaskOnly: 0 });
  });

  it('counts a wrong day as wrong and as missed', () => {
    const found = [{ task: 1, day: '2027-01-13' }];
    expect(scoreOf([login], found)).toEqual({ right: 0, wrong: 1, missed: 1, rightTaskOnly: 1 });
    expect(scoreOf([login], [{ task: 1, waitsFor: 2 }])).toMatchObject({ wrong: 1, missed: 1 });
  });
});
