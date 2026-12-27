import { z } from 'zod';
import { imageSchema } from './image.js';
import { nameSchema } from './name.js';

export const currentUserSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  image: z.string().nullable(),
  /** Looks around without an account. Cannot turn on the AI or invite people. */
  isGuest: z.boolean(),
});
export type CurrentUser = z.infer<typeof currentUserSchema>;

// What people can change about themselves. An update has only the changed part.
export const profileSchema = z
  .object({ name: nameSchema, image: imageSchema.nullable() })
  .partial();
export type Profile = z.infer<typeof profileSchema>;
