import { eq, sql } from 'drizzle-orm';
import type { AuditAction, Change } from '@driftline/shared';
import { auditLog, workspaces } from './db/schema.js';
import type { WorkspaceTx } from './db/withWorkspace.js';
import { CHANNEL, type Notice } from './live/channel.js';

export type NewAuditEntry = typeof auditLog.$inferInsert & { action: AuditAction };

/**
 * Records one or more changes in a workspace, and tells everyone who has it open.
 * It needs the same `tx` as the changes themselves, so all of it is saved together
 * or not at all.
 */
export async function writeAudit(tx: WorkspaceTx, ...entries: [NewAuditEntry, ...NewAuditEntry[]]) {
  const { workspaceId } = entries[0];
  // Adding to the counter also locks it until we are saved. So changes in one
  // workspace get their numbers in the order in which others can see them. A normal
  // Postgres sequence cannot promise that: 8 can become visible before 7.
  const [workspace] = await tx
    .update(workspaces)
    .set({ lastChange: sql`${workspaces.lastChange} + ${entries.length}` })
    .where(eq(workspaces.id, workspaceId))
    .returning({ lastChange: workspaces.lastChange });
  const firstSeq = workspace!.lastChange - entries.length + 1;
  const rows = entries.map((entry, index) => ({ ...entry, seq: firstSeq + index }));
  await tx.insert(auditLog).values(rows);

  // Postgres delivers these only when the transaction is saved.
  const notices = rows.map((row): Notice => ({
    type: 'change',
    workspaceId,
    change: toChange(row),
    entityId: row.entityId,
  }));
  await tx.execute(sql`
    SELECT pg_notify(${CHANNEL}, notice)
    FROM json_array_elements_text(${JSON.stringify(notices.map((notice) => JSON.stringify(notice)))}::json) AS notice
  `);
}

type AuditRow = Pick<NewAuditEntry, 'action' | 'entityType' | 'entityId' | 'projectId'> & {
  seq: number;
};

/** The part of an audit row that every member may know: what kind of thing changed. */
export function toChange({ seq, action, entityType, entityId, projectId }: AuditRow): Change {
  return {
    seq,
    action,
    projectId: projectId ?? null,
    taskId: entityType === 'task' ? entityId : null,
  };
}
