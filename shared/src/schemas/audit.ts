import { z } from 'zod';

// Everything the audit log can record. A new kind of change is added here first.
export const auditActionSchema = z.enum([
  'workspace.created',
  'workspace.renamed',
  'workspace.logo_changed',
  'workspace.ai_changed',
  'workspace.deleted',
  'invite.created',
  'invite.revoked',
  'member.joined',
  'member.role_changed',
  'member.job_title_changed',
  'member.removed',
  'member.left',
  'role.created',
  'role.changed',
  'role.deleted',
  'project.created',
  'project.changed',
  'project.image_changed',
  'project.deleted',
  'task.created',
  'task.changed',
  'task.moved',
  'task.deleted',
  'task.dependency_added',
  'task.dependency_removed',
  'comment.created',
  'comment.edited',
  'comment.deleted',
  'message.sent',
  'message.deleted',
  'document.created',
  'document.changed',
  'document.deleted',
  'document.moved',
  'folder.created',
  'folder.renamed',
  'folder.deleted',
  'decision.made',
  'decision.deleted',
  'github.connected',
  'github.confirmed',
  'github.disconnected',
  'pull_request.changed',
  'pull_request.unlinked',
  'calendar.link_created',
  'calendar.link_removed',
  'suggestion.created',
  'suggestion.approved',
  'suggestion.refused',
  'suggestion.replaced',
  'suggestion.withdrawn',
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
  /** The project it happened in, with the name it has now. */
  projectName: z.string().nullable(),
  /** The task the change was about, with the title it has now. */
  taskTitle: z.string().nullable(),
  /** The document it was about, with the title it has now. */
  documentTitle: z.string().nullable(),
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
