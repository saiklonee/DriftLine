import { readFileSync } from 'node:fs';
import { z } from 'zod';
import type { Chat, ChatMessage, Found } from '../ai/find-delays.js';

// The 100 made-up chat messages, each with the right answer next to it.

/** The people and tasks have simple ids: "Leo" and "1". */
const expectedSchema = z.union([
  z.strictObject({ task: z.number(), day: z.string() }),
  z.strictObject({ task: z.number(), waitsFor: z.number() }),
]);
export type Expected = z.infer<typeof expectedSchema>;

const wordsSchema = z.object({ by: z.string(), said: z.string() });
const messageSchema = wordsSchema.extend({
  kind: z.enum(['delay', 'blocker', 'vague', 'over', 'other', 'order']),
  /** What was said just before, when the message makes no sense alone. */
  before: z.array(wordsSchema).default([]),
  /** Empty: the AI must stay quiet. */
  expect: z.array(expectedSchema),
  /** Kept back until the end, and never used to improve the instructions. */
  forFinal: z.boolean(),
});
export type MeasuredMessage = z.infer<typeof messageSchema>;

const fileSchema = z.object({
  today: z.string(),
  tasks: z.array(
    z.object({
      number: z.number(),
      title: z.string(),
      owner: z.string().nullable(),
      status: z.enum(['todo', 'in_progress']),
      dueOn: z.string(),
      expectedOn: z.string().nullable(),
      waitsFor: z.array(z.number()),
    }),
  ),
  messages: z.array(messageSchema),
});

const file = fileSchema.parse(
  JSON.parse(readFileSync(new URL('messages.json', import.meta.url), 'utf8')),
);
export const { today, messages } = file;

/** The same project each time, with one new message. */
export function chatWith({ by, said, before }: MeasuredMessage): Chat {
  const write = (author: string, body: string, id: string): ChatMessage => ({
    id,
    authorId: author,
    authorName: author,
    body,
    day: today,
  });
  return {
    oldMessages: before.map((old, index) => write(old.by, old.said, `old ${index}`)),
    newMessages: [write(by, said, 'new')],
    tasks: file.tasks.map(({ number, title, status, owner, dueOn, expectedOn }) => ({
      id: String(number),
      number,
      title,
      status,
      assigneeId: owner,
      dueOn,
      expectedOn,
    })),
    links: file.tasks.flatMap(({ number, waitsFor }) =>
      waitsFor.map((other) => ({ taskId: String(number), dependsOnId: String(other) })),
    ),
    names: new Map(['Leo', 'Mia', 'Tom', 'Ada'].map((name) => [name, name])),
  };
}

/** What was found, in the short form of the file. */
export function toExpected({ taskId, proposal }: Found): Expected {
  const task = Number(taskId);
  return proposal.kind === 'delay'
    ? { task, day: proposal.expectedOn }
    : { task, waitsFor: Number(proposal.waitsFor) };
}
