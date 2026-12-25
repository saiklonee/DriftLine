import { z } from 'zod';

// The API and the web app both use this schema, so they cannot disagree
// about what the health check returns.
export const healthSchema = z.object({
  status: z.literal('ok'),
  service: z.literal('api'),
});

export type Health = z.infer<typeof healthSchema>;
