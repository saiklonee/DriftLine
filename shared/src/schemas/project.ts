import { z } from 'zod';
import { imageSchema } from './image.js';
import { nameSchema } from './name.js';

/** A day without a time, such as "2027-01-31". It is the same day for everyone. */
export const daySchema = z.iso
  .date('Choose a real date.')
  // Dates written like this sort as text. The limits stop typing mistakes such as 0027.
  .refine((day) => day >= '2000-01-01' && day < '2100-01-01', 'Choose a year from 2000 to 2099.');

export const projectSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  // The readable part of the address: /w/acme/p/website
  slug: z.string(),
  image: z.string().nullable(),
  dueOn: z.string().nullable(),
  /** The project manager, who assigns its tasks. Null if there is none. */
  managerId: z.string().nullable(),
  taskCount: z.int(),
  doneCount: z.int(),
  /** When someone else last wrote in the chat. Null if nobody has. */
  lastMessageAt: z.coerce.date().nullable(),
});
export type Project = z.infer<typeof projectSchema>;

export const projectListSchema = z.array(projectSchema);

export const newProjectSchema = z.object({ name: nameSchema, dueOn: daySchema.nullable() });
export type NewProject = z.infer<typeof newProjectSchema>;

// An update has only the changed fields. Null removes the date or the manager.
export const projectChangeSchema = newProjectSchema
  .extend({ managerId: z.string().nullable() })
  .partial();
export type ProjectChange = z.infer<typeof projectChangeSchema>;

// Null removes the picture.
export const projectImageSchema = z.object({ image: imageSchema.nullable() });
