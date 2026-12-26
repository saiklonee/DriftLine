import { z } from 'zod';
import { accessSchema, isPossible, roleSchema } from './role.js';

// Nobody can be invited as an owner. An owner can promote them after they join.
export const newInviteSchema = z
  .object({
    // Accounts are saved in lower case, so "Lee@Acme.com" must match "lee@acme.com".
    email: z.string().trim().toLowerCase().pipe(z.email('Enter an email address.').max(254)),
    role: roleSchema.exclude(['owner']),
    customRoleId: z.uuid().nullable().default(null),
  })
  .refine(isPossible, 'Only a member can have a custom role.');
export type NewInvite = z.infer<typeof newInviteSchema>;

/** An invite that is still waiting for an answer. */
export const inviteSchema = z.object({
  id: z.uuid(),
  email: z.string(),
  ...accessSchema.shape,
  invitedBy: z.string(),
  expiresAt: z.coerce.date(),
});
export type Invite = z.infer<typeof inviteSchema>;

export const inviteListSchema = z.array(inviteSchema);

// The secret part of the link. The API sends it once and keeps only its hash.
export const inviteTokenSchema = z.object({ token: z.string().min(1).max(100) });

export const newInviteAnswerSchema = inviteTokenSchema.extend({
  /** False when emails are off, or did not work. Then someone has to send the link. */
  isEmailed: z.boolean(),
});
export type NewInviteAnswer = z.infer<typeof newInviteAnswerSchema>;

/** What the person holding the link may see before they join. */
export const invitePreviewSchema = z.object({
  workspaceId: z.uuid(),
  workspaceName: z.string(),
  workspaceLogo: z.string().nullable(),
  email: z.string(),
  ...accessSchema.shape,
  invitedBy: z.string(),
});
export type InvitePreview = z.infer<typeof invitePreviewSchema>;
