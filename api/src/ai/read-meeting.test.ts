import { beforeEach, describe, expect, it } from 'vitest';
import { answerWith, forgetQuestions, questions } from '../test/fake-ai.js';
import { readMeeting, toMeeting, type MeetingAnswer } from './read-meeting.js';

const people = [
  { userId: 'sara', name: 'Sara', jobTitle: 'Developer' },
  { userId: 'tom', name: 'Tom', jobTitle: null },
];
const transcript = {
  body: 'Sara: So we launch on the 14th.\nTom: Yes. I will write\nthe texts by Friday.',
  heldOn: '2030-01-07',
};
const task = { title: 'Write the texts', quote: 'I will write', owner: 2, due: '2030-01-11' };
const read = (answer: Partial<MeetingAnswer>) =>
  toMeeting({ decisions: [], tasks: [], ...answer }, transcript, people);

beforeEach(forgetQuestions);

describe('what the AI gets to see', () => {
  it('is a calendar from the day of the meeting, the people and the transcript', async () => {
    answerWith({ decisions: [], tasks: [] });
    await readMeeting(transcript, people);
    const [question] = questions();
    expect(question).toContain('CALENDAR\nMonday 2030-01-07\nTuesday 2030-01-08');
    expect(question).toContain('PEOPLE\n1. Sara, Developer\n2. Tom\n');
    expect(question).toContain(`TRANSCRIPT\n${transcript.body}`);
  });
});

describe('the checks of its answer', () => {
  it('keeps what is proven, with the real person and day', () => {
    const found = read({
      decisions: [{ text: 'Launch on 14 January', quote: 'we launch on the 14th' }],
      tasks: [task],
    });
    expect(found).toEqual({
      decisions: [{ text: 'Launch on 14 January', quote: 'we launch on the 14th' }],
      tasks: [
        { title: 'Write the texts', quote: 'I will write', assigneeId: 'tom', dueOn: '2030-01-11' },
      ],
    });
  });

  it.each(['We hired Bob', '', '   ', 'WE LAUNCH'])(
    'throws away an entry when nobody said "%s"',
    (quote) => {
      const found = read({ decisions: [{ text: 'x', quote }], tasks: [{ ...task, quote }] });
      expect(found).toEqual({ decisions: [], tasks: [] });
    },
  );

  it('knows a quote that goes over the end of a line', () => {
    const quote = 'I will write the texts';
    expect(read({ tasks: [{ ...task, quote }] }).tasks[0]?.quote).toBe(quote);
  });

  it.each([
    ['a person who is not in the list', { owner: 7 }, { assigneeId: null }],
    ['nobody', { owner: null }, { assigneeId: null }],
    ['a day before the meeting', { due: '2030-01-06' }, { dueOn: null }],
    ['a day that does not exist', { due: '2030-02-31' }, { dueOn: null }],
    ['words instead of a day', { due: 'Friday' }, { dueOn: null }],
  ])('leaves the field empty for %s', (_name, change, expected) => {
    expect(read({ tasks: [{ ...task, ...change }] }).tasks[0]).toMatchObject(expected);
  });

  it('leaves out an entry without words, and cuts one that is far too long', () => {
    const [long, ...none] = read({
      tasks: [
        { ...task, title: ' \n ' },
        { ...task, title: 'x'.repeat(300) },
      ],
    }).tasks;
    expect(long?.title).toHaveLength(200);
    expect(none).toEqual([]);
  });
});
