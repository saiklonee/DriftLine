import { z } from 'zod';
import { daySchema } from './project.js';

/** The columns of the board, from left to right. */
export const taskStatusSchema = z.enum(['todo', 'in_progress', 'done']);
export type TaskStatus = z.infer<typeof taskStatusSchema>;

export const titleSchema = z
  .string()
  .trim()
  .min(1, 'Enter a title.')
  .max(200, 'Use 200 characters or fewer.');

export const taskSchema = z.object({
  id: z.uuid(),
  projectId: z.uuid(),
  /** 1, 2, 3 in each project. People see it as #3. */
  number: z.int(),
  title: z.string(),
  description: z.string(),
  status: taskStatusSchema,
  assigneeId: z.string().nullable(),
  startOn: z.string().nullable(),
  dueOn: z.string().nullable(),
  /** When it will really be finished, if someone knows better than the plan. */
  expectedOn: z.string().nullable(),
  /** The tasks that must be finished before this one. */
  waitsFor: z.array(z.uuid()),
  commentCount: z.int(),
});
export type Task = z.infer<typeof taskSchema>;

/** Sorted the way the board shows them, from top to bottom. */
export const taskListSchema = z.array(taskSchema);

export const newTaskSchema = z.object({ title: titleSchema, status: taskStatusSchema });
export type NewTask = z.infer<typeof newTaskSchema>;

// An update has only the changed fields. Null removes a date or the person. The status
// is not here: it goes together with a place on the board, so it is a move.
export const taskChangeSchema = z
  .object({
    title: titleSchema,
    description: z.string().trim().max(4000, 'Use 4,000 characters or fewer.'),
    assigneeId: z.string().nullable(),
    startOn: daySchema.nullable(),
    dueOn: daySchema.nullable(),
    expectedOn: daySchema.nullable(),
  })
  .partial();
export type TaskChange = z.infer<typeof taskChangeSchema>;

export const taskMoveSchema = z.object({
  status: taskStatusSchema,
  /** The task that will be right above it. Null means the top of the column. */
  afterId: z.uuid().nullable(),
});
export type TaskMove = z.infer<typeof taskMoveSchema>;

export const newDependencySchema = z.object({ dependsOnId: z.uuid() });

/** One line in the results of Ctrl K. */
export const foundTaskSchema = taskSchema
  .pick({ id: true, number: true, title: true, status: true })
  .extend({ projectName: z.string(), projectSlug: z.string() });
export type FoundTask = z.infer<typeof foundTaskSchema>;

export const foundTaskListSchema = z.array(foundTaskSchema);

export const taskSearchSchema = z.object({ q: z.string().trim().min(1).max(100) });
