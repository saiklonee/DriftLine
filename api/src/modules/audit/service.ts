import { and, desc, eq, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { auditPageSchema, type AuditPage } from '@driftline/shared';
import { user } from '../../db/auth-schema.js';
import { auditLog, documents, projects, tasks } from '../../db/schema.js';
import { withWorkspace } from '../../db/withWorkspace.js';
import { requirePermission } from '../access.js';

const PAGE_SIZE = 30;

/** One page of history, newest first. `before` is the last entry you already have. */
export async function listAudit(
  userId: string,
  workspaceId: string,
  before?: string,
): Promise<AuditPage> {
  return withWorkspace(userId, workspaceId, async (tx, access) => {
    requirePermission(access, 'audit.read');
    // The user table is joined twice: for who did it, and for whom it was about.
    const actor = alias(user, 'actor');
    const member = alias(user, 'member');

    // Continues after a known entry instead of counting ("skip 30"), so entries
    // added in the meantime cannot make a page repeat or skip any.
    const olderThanCursor = before
      ? sql`(${auditLog.createdAt}, coalesce(${auditLog.seq}, 0), ${auditLog.id}) < (
          SELECT created_at, coalesce(seq, 0), id FROM audit_log
          WHERE id = ${before} AND workspace_id = ${workspaceId}
        )`
      : undefined;

    const rows = await tx
      .select({
        id: auditLog.id,
        action: auditLog.action,
        actorId: actor.id,
        actorName: actor.name,
        memberName: member.name,
        projectName: projects.name,
        taskTitle: tasks.title,
        documentTitle: documents.title,
        before: auditLog.before,
        after: auditLog.after,
        createdAt: auditLog.createdAt,
      })
      .from(auditLog)
      .innerJoin(actor, eq(actor.id, auditLog.actorUserId))
      .leftJoin(member, and(eq(auditLog.entityType, 'member'), eq(member.id, auditLog.entityId)))
      .leftJoin(
        projects,
        and(
          eq(projects.workspaceId, workspaceId),
          or(
            eq(projects.id, auditLog.projectId),
            // Older rows have no project_id. entity_id is text, because people have
            // text ids and projects have uuids.
            and(
              eq(auditLog.entityType, 'project'),
              eq(sql`${projects.id}::text`, auditLog.entityId),
            ),
          ),
        ),
      )
      .leftJoin(
        tasks,
        and(
          eq(tasks.workspaceId, workspaceId),
          or(
            and(
              eq(auditLog.entityType, 'task'),
              eq(sql`${tasks.id}::text`, auditLog.entityId),
            ),
            // A suggestion says in its values which task it is about.
            and(
              eq(auditLog.entityType, 'suggestion'),
              eq(sql`${tasks.id}::text`, sql`${auditLog.after}->>'taskId'`),
            ),
          ),
        ),
      )
      .leftJoin(
        documents,
        and(
          eq(documents.workspaceId, workspaceId),
          or(
            and(
              eq(auditLog.entityType, 'document'),
              eq(sql`${documents.id}::text`, auditLog.entityId),
            ),
            // A decision and the suggestion of a meeting say which transcript it was.
            eq(sql`${documents.id}::text`, sql`${auditLog.after}->>'documentId'`),
          ),
        ),
      )
      .where(and(eq(auditLog.workspaceId, workspaceId), olderThanCursor))
      // Changes that were saved together have the same time, but not the same number.
      .orderBy(desc(auditLog.createdAt), desc(sql`coalesce(${auditLog.seq}, 0)`), desc(auditLog.id))
      .limit(PAGE_SIZE + 1); // one extra, to know whether there is a next page

    const entries = rows.slice(0, PAGE_SIZE);
    const hasMore = rows.length > PAGE_SIZE;
    return auditPageSchema.parse({ entries, nextCursor: hasMore ? entries.at(-1)!.id : null });
  });
}
