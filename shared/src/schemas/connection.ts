import { z } from 'zod';

/** An app, such as Claude, that a person connected with their account. */
export const connectionSchema = z.object({
  id: z.string(),
  /** The app chose this name itself. */
  appName: z.string(),
  connectedAt: z.coerce.date(),
  /** An app that is in use gets a new token about once an hour, so this is not exact. */
  usedAt: z.coerce.date(),
});
export type Connection = z.infer<typeof connectionSchema>;

export const connectionListSchema = z.object({
  /** The address to give to the app. */
  address: z.string(),
  connections: z.array(connectionSchema),
});
export type ConnectionList = z.infer<typeof connectionListSchema>;
