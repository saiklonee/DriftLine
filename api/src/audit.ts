import type { WorkspaceTx } from './db/withWorkspace.js';
import { auditLog } from './db/schema.js';

type AuditEntry = typeof auditLog.$inferInsert;

/**
 * Records a change. It needs the same `tx` as the change itself, so the two are
 * saved together or not at all.
 */
export async function writeAudit(tx: WorkspaceTx, entry: AuditEntry) {
  await tx.insert(auditLog).values(entry);
}
