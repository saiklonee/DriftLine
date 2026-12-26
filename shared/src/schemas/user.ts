import { z } from 'zod';

export const currentUserSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  image: z.string().nullable(),
});
export type CurrentUser = z.infer<typeof currentUserSchema>;
