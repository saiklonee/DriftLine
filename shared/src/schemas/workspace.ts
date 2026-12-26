import { z } from 'zod';
import { imageSchema } from './image.js';
import { nameSchema } from './name.js';
import { accessSchema } from './role.js';

export const workspaceSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  // The readable part of the address: /w/acme
  slug: z.string(),
  logo: z.string().nullable(),
  // The role of the person asking, not of the workspace.
  ...accessSchema.shape,
  /** The owner lets the AI read the chat, and briefs. */
  isAiEnabled: z.boolean(),
  /** The number of the last change in it. Live updates continue from here. */
  lastChange: z.int(),
});
export type Workspace = z.infer<typeof workspaceSchema>;

export const workspaceListSchema = z.array(workspaceSchema);

// The body for both "create" and "rename".
export const workspaceNameSchema = z.object({ name: nameSchema });

// Null removes the logo.
export const workspaceLogoSchema = z.object({ logo: imageSchema.nullable() });

// The person types the workspace's name to confirm that they want to delete it.
export const deleteWorkspaceSchema = z.object({ confirmName: z.string() });
