import { z } from 'zod';

/** What this server can do. Asked before the login, so it says nothing about anyone. */
export const featuresSchema = z.object({ canSendEmail: z.boolean() });
export type Features = z.infer<typeof featuresSchema>;
