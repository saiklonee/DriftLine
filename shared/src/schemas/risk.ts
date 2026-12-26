import { z } from 'zod';
import { daySchema } from './project.js';
import { taskSchema } from './task.js';

// What the workspace asks the API: how are all projects doing, and what do I have to
// know? For one open project the browser has all tasks, and calculates it itself.

/** Today is a different day in Tokyo and in New York, so the browser says which one. */
export const riskQuerySchema = z.object({ today: daySchema });

export const projectRiskSchema = z.object({
  projectId: z.uuid(),
  /** When its last open task will be finished. */
  finishOn: z.string(),
  /** Working days after its due date. 0 when it is in time or has no due date. */
  daysLate: z.int(),
});
export type ProjectRisk = z.infer<typeof projectRiskSchema>;

/** One of your own tasks that will be late, or is due by the next working day. */
export const taskWarningSchema = taskSchema
  .pick({ id: true, number: true, title: true, dueOn: true, projectId: true })
  .extend({
    daysLate: z.int(),
    /** The task where the delay begins, if that is another one. */
    because: taskSchema.pick({ number: true, title: true }).nullable(),
  });
export type TaskWarning = z.infer<typeof taskWarningSchema>;

export const riskSchema = z.object({
  projects: z.array(projectRiskSchema),
  myTasks: z.array(taskWarningSchema),
});
export type Risk = z.infer<typeof riskSchema>;
