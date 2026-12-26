import { z } from 'zod';

// Everything the audit log can record. A new kind of change is added here first.
export const auditActionSchema = z.enum([
  'workspace.created',
  'workspace.renamed',
  'workspace.logo_changed',
  'workspace.deleted',
  'invite.created',
  'invite.revoked',
  'member.joined',
  'member.role_changed',
  'member.removed',
  'member.left',
  'project.created',
  'project.changed',
  'project.image_changed',
  'project.deleted',
]);
export type AuditAction = z.infer<typeof auditActionSchema>;

const valuesSchema = z.record(z.string(), z.unknown()).nullable();

export const auditEntrySchema = z.object({
  id: z.uuid(),
  action: auditActionSchema,
  actorId: z.string(),
  actorName: z.string(),
  /** The member the change was about. Null when it was not about a member. */
  memberName: z.string().nullable(),
  /** The project the change was about, with the name it has now. */
  projectName: z.string().nullable(),
  before: valuesSchema,
  after: valuesSchema,
  createdAt: z.coerce.date(),
});
export type AuditEntry = z.infer<typeof auditEntrySchema>;

export const auditPageSchema = z.object({
  entries: z.array(auditEntrySchema),
  /** Send this back as `before` to get older entries. Null on the last page. */
  nextCursor: z.uuid().nullable(),
});
export type AuditPage = z.infer<typeof auditPageSchema>;

export const auditQuerySchema = z.object({ before: z.uuid().optional() });
