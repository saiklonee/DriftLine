import { z } from 'zod';
import { daySchema } from './project.js';

// What happened in a week, and what comes next. Calculated from the audit log and the
// risk engine, so there is nothing in it that did not happen.

export const weekQuerySchema = z
  .object({
    /** A week starts at midnight where the reader is, so the browser says when that was. */
    from: z.iso.datetime().transform((time) => new Date(time)),
    to: z.iso.datetime().transform((time) => new Date(time)),
    today: daySchema,
  })
  .refine(({ from, to }) => from < to && to.getTime() - from.getTime() <= 8 * 86_400_000, {
    message: 'Choose one week.',
  });
export type WeekQuery = z.infer<typeof weekQuerySchema>;

const taskInWeekSchema = z.object({
  number: z.int(),
  title: z.string(),
  assigneeName: z.string().nullable(),
});

export const projectWeekSchema = z.object({
  projectId: z.uuid(),
  addedCount: z.int(),
  finished: z.array(taskInWeekSchema),
  /** Tasks that will be finished later than was planned at the start of the week. */
  moved: z.array(taskInWeekSchema.extend({ fromDay: z.string(), toDay: z.string() })),
  decisions: z.array(z.object({ text: z.string(), documentId: z.uuid() })),
  /** Open tasks that will be late, as it is now. Empty for a week in the past. */
  late: z.array(taskInWeekSchema.extend({ daysLate: z.int() })),
  /** Open tasks that are due in the next 7 days. Empty for a week in the past. */
  next: z.array(taskInWeekSchema.extend({ dueOn: z.string() })),
});
export type ProjectWeek = z.infer<typeof projectWeekSchema>;

/** Only the projects in which something happened, is late or comes next. */
export const weekSchema = z.array(projectWeekSchema);
