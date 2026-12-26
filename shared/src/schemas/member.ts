import { z } from 'zod';
import { roleSchema } from './workspace.js';

export const memberSchema = z.object({
  userId: z.string(),
  name: z.string(),
  email: z.string(),
  image: z.string().nullable(),
  role: roleSchema,
  joinedAt: z.coerce.date(), // JSON has no dates, so this turns the text back into one
});
export type Member = z.infer<typeof memberSchema>;

export const memberListSchema = z.array(memberSchema);

export const changeRoleSchema = z.object({ role: roleSchema });
