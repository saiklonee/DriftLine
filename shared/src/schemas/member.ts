import { z } from 'zod';
import { roleSchema } from './workspace.js';

export const memberSchema = z.object({
  userId: z.string(),
  name: z.string(),
  email: z.string(),
  image: z.string().nullable(),
  role: roleSchema,
  /** What they do here, such as "Web designer". Only words: rights come from the role. */
  jobTitle: z.string().nullable(),
  joinedAt: z.coerce.date(), // JSON has no dates, so this turns the text back into one
});
export type Member = z.infer<typeof memberSchema>;

export const memberListSchema = z.array(memberSchema);

export const MAX_JOB_TITLE = 40;

export const changeJobTitleSchema = z.object({
  jobTitle: z
    .string()
    .trim()
    .max(MAX_JOB_TITLE, `Use ${MAX_JOB_TITLE} characters or fewer.`)
    // An empty field removes it.
    .transform((title) => title || null),
});

export const changeRoleSchema = z.object({ role: roleSchema });
