import { expect, it } from 'vitest';
import { rewind, type TaskState } from './rewind.js';

const at = (day: number) => new Date(Date.UTC(2030, 0, day));
const now: TaskState = { status: 'done', dueOn: '2030-01-20', expectedOn: null };
// The newest one first, like the audit log gives them.
const entries = [
  { action: 'task.moved', before: { status: 'todo', position: 1 }, createdAt: at(9) },
  { action: 'task.changed', before: { dueOn: '2030-01-10', title: 'Old' }, createdAt: at(5) },
  { action: 'task.created', before: null, createdAt: at(2) },
];

it('is the task of today when nothing changed since then', () => {
  expect(rewind(now, entries, at(10))).toEqual(now);
});

it('undoes the changes one after another', () => {
  expect(rewind(now, entries, at(7))).toEqual({ ...now, status: 'todo' });
  expect(rewind(now, entries, at(3))).toEqual({ ...now, status: 'todo', dueOn: '2030-01-10' });
});

it('is nothing before the task was created', () => {
  expect(rewind(now, entries, at(1))).toBeNull();
});

it('counts a change at exactly that moment as later', () => {
  expect(rewind(now, entries, at(9))?.status).toBe('todo');
});
