import { z } from 'zod';
import { auditActionSchema } from './audit.js';

// What travels over the live connection. It says THAT something changed, never what
// it says now. The browser then asks the API for it, which checks again who may see it.

export const changeSchema = z.object({
  /** The number of this change in its workspace: 1, 2, 3, without gaps. */
  seq: z.int(),
  action: auditActionSchema,
  projectId: z.uuid().nullable(),
  taskId: z.uuid().nullable(),
});
export type Change = z.infer<typeof changeSchema>;

/** Someone who has the workspace open, and the project they are looking at. */
export const personHereSchema = z.object({
  userId: z.string(),
  projectId: z.uuid().nullable(),
});
export type PersonHere = z.infer<typeof personHereSchema>;

/** From the API to the browser. */
export const liveMessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('changes'), changes: z.array(changeSchema) }),
  // You missed too many changes to list them. Load everything again.
  z.object({ type: z.literal('start-over'), seq: z.int() }),
  z.object({ type: z.literal('people'), people: z.array(personHereSchema) }),
]);
export type LiveMessage = z.infer<typeof liveMessageSchema>;

/** From the browser to the API, every 20 seconds and when you open another project. */
export const hereSchema = z.object({ projectId: z.uuid().nullable() });

export const liveQuerySchema = z.object({ after: z.coerce.number().int().min(0) });
