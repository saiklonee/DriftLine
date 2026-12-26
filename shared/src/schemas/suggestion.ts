import { z } from 'zod';
import { pullRequestSchema } from './github.js';
import { daySchema } from './project.js';
import { taskSchema, titleSchema } from './task.js';

// What the AI, GitHub or a connected app proposes. A suggestion changes nothing by itself: a
// person approves it, and may correct it first.

/** delay: a new expected finish. blocker: one task waits for another. plan: new tasks.
    meeting: the decisions and tasks of a transcript. done: its pull request was merged. */
export const suggestionKindSchema = z.enum(['delay', 'blocker', 'plan', 'meeting', 'done']);
export type SuggestionKind = z.infer<typeof suggestionKindSchema>;

export const suggestionStatusSchema = z.enum([
  'pending',
  'approved',
  'refused',
  /** There is a newer suggestion about the same thing. */
  'replaced',
  /** The message or the task it was about is deleted. */
  'withdrawn',
]);
export type SuggestionStatus = z.infer<typeof suggestionStatusSchema>;

export const MOST_PLANNED_TASKS = 30;
export const MOST_PLANNED_DAYS = 60;
export const MOST_BRIEF_CHARACTERS = 6000;

export const plannedTaskSchema = z.object({
  /** Only for the links between the tasks of this plan. They have no id yet. */
  key: z.string().min(1).max(40),
  title: titleSchema,
  assigneeId: z.string().nullable(),
  /** How many working days it takes. */
  days: z
    .int('Enter whole days.')
    .min(1, 'A task takes at least 1 day.')
    .max(MOST_PLANNED_DAYS, `A task can take at most ${MOST_PLANNED_DAYS} days.`),
  /** A day that is fixed, such as a launch. All others follow from the days and links. */
  fixedOn: daySchema.nullable(),
  /** The keys of the tasks that must be finished before it. */
  waitsFor: z.array(z.string()).max(MOST_PLANNED_TASKS),
});
export type PlannedTask = z.infer<typeof plannedTaskSchema>;

export const planSchema = z.object({
  startOn: daySchema,
  tasks: z
    .array(plannedTaskSchema)
    .min(1, 'Keep at least one task.')
    .max(MOST_PLANNED_TASKS, `A plan can have at most ${MOST_PLANNED_TASKS} tasks.`),
});
export type Plan = z.infer<typeof planSchema>;

export const MOST_FROM_MEETING = 30;

/** What a meeting decided, and who does what. The quote is the proof for each of them. */
export const meetingSchema = z.object({
  decisions: z
    .array(
      z.object({
        text: z.string().trim().min(1, 'Enter the decision.').max(500, 'Use 500 characters or fewer.'),
        quote: z.string(),
      }),
    )
    .max(MOST_FROM_MEETING),
  tasks: z
    .array(
      z.object({
        title: titleSchema,
        quote: z.string(),
        assigneeId: z.string().nullable(),
        dueOn: daySchema.nullable(),
      }),
    )
    .max(MOST_FROM_MEETING),
});
export type Meeting = z.infer<typeof meetingSchema>;

const aboutTaskSchema = taskSchema.pick({
  id: true,
  number: true,
  title: true,
  status: true,
  assigneeId: true,
  dueOn: true,
  expectedOn: true,
});

/** The pull request that was merged. Its title is the `source` of the suggestion. */
export const mergedPullRequestSchema = pullRequestSchema.pick({
  repository: true,
  number: true,
  url: true,
});
export type MergedPullRequest = z.infer<typeof mergedPullRequestSchema>;

export const suggestionSchema = z.object({
  id: z.uuid(),
  projectId: z.uuid(),
  kind: suggestionKindSchema,
  status: suggestionStatusSchema,
  /** The words it comes from. Null when that message was deleted. */
  source: z.string().nullable(),
  messageId: z.uuid().nullable(),
  /** The transcript it comes from. */
  documentId: z.uuid().nullable(),
  /** The connected app that reported it for the author, such as Claude. */
  app: z.string().nullable(),
  /** Who wrote the message or the brief, or connected GitHub or the app. */
  authorName: z.string(),
  createdAt: z.coerce.date(),
  /** Null while it is pending, and when nobody decided it. */
  decidedBy: z.string().nullable(),
  decidedAt: z.coerce.date().nullable(),
  /** The task it is about, as it is now. Null for a plan. */
  task: aboutTaskSchema.nullable(),
  /** For a blocker: the task that has to be finished first. */
  waitsFor: aboutTaskSchema.pick({ id: true, number: true, title: true }).nullable(),
  /** For a delay: the new expected finish. Once approved, the day that was approved. */
  expectedOn: z.string().nullable(),
  /** For a plan. Once approved, the plan that was approved. */
  plan: planSchema.nullable(),
  /** For a meeting. Once approved, what was approved. */
  meeting: meetingSchema.nullable(),
  /** For "done". */
  pullRequest: mergedPullRequestSchema.nullable(),
});
export type Suggestion = z.infer<typeof suggestionSchema>;

export const suggestionListSchema = z.object({
  pending: z.array(suggestionSchema),
  /** The last ones that are not open any more, newest first. */
  decided: z.array(suggestionSchema),
  /** Some messages wait to be read, because the AI cannot be reached or was used up. */
  isBehind: z.boolean(),
});
export type SuggestionList = z.infer<typeof suggestionListSchema>;

/** What a person approves. It may differ from what was proposed. */
export const approvalSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('delay'),
    expectedOn: daySchema,
    /** The dates on the screen. If they changed in the meantime, nothing happens. */
    seen: z.object({ dueOn: daySchema.nullable(), expectedOn: daySchema.nullable() }),
  }),
  z.object({ kind: z.literal('blocker') }),
  z.object({ kind: z.literal('done') }),
  z.object({ kind: z.literal('plan'), plan: planSchema }),
  z.object({ kind: z.literal('meeting'), meeting: meetingSchema }),
]);
export type Approval = z.infer<typeof approvalSchema>;

export const briefSchema = z.object({
  brief: z
    .string()
    .trim()
    .min(1, 'Paste a brief first.')
    .max(MOST_BRIEF_CHARACTERS, 'Use 6,000 characters or fewer.'),
  startOn: daySchema,
});
export type Brief = z.infer<typeof briefSchema>;

/** The answer after the AI made something of a brief or a transcript. */
export const newSuggestionSchema = z.object({ suggestionId: z.uuid() });
export type NewSuggestion = z.infer<typeof newSuggestionSchema>;

export const aiSettingSchema = z.object({ isEnabled: z.boolean() });
