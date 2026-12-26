import { and, eq, isNull } from 'drizzle-orm';
import { can, type Meeting } from '@driftline/shared';
import { writeAudit, type NewAuditEntry } from '../../audit.js';
import { decisions } from '../../db/schema.js';
import { withWorkspace, type WorkspaceTx } from '../../db/withWorkspace.js';
import { HttpError } from '../../errors.js';
import { lockWorkspace, notAllowed, type Actor } from '../access.js';
import { findProject } from '../projects/service.js';

type Place = { workspaceId: string; projectId: string; documentId: string };

/** Saves the decisions of an approved meeting. */
export async function createDecisions(
  tx: WorkspaceTx,
  actor: Actor,
  place: Place,
  made: Meeting['decisions'],
): Promise<NewAuditEntry[]> {
  if (made.length === 0) return [];
  const saved = await tx
    .insert(decisions)
    .values(made.map(({ text, quote }) => ({ ...place, text, quote, createdBy: actor.userId })))
    .returning({ id: decisions.id });
  return saved.map(({ id }) => ({
    ...aboutDecision(actor, place, id),
    action: 'decision.made',
    // Without the words: the decision's own row has them, and nobody can change them there.
    after: { documentId: place.documentId },
  }));
}

/** Hides a decision that was wrong, or does not count any more. */
export async function deleteDecision(
  actor: Actor,
  workspaceId: string,
  decisionId: string,
): Promise<void> {
  await withWorkspace(actor.userId, workspaceId, async (tx, access) => {
    await lockWorkspace(tx, workspaceId);
    const isDecision = and(eq(decisions.workspaceId, workspaceId), eq(decisions.id, decisionId));
    const [decision] = await tx
      .select()
      .from(decisions)
      .where(and(isDecision, isNull(decisions.deletedAt)));
    if (!decision) throw new HttpError(404, 'Decision not found.');
    await findProject(tx, workspaceId, decision.projectId);
    if (decision.createdBy !== actor.userId && !can(access, 'discussion.moderate')) {
      throw notAllowed();
    }

    const deletedAt = new Date();
    const { documentId } = decision;
    await tx.update(decisions).set({ deletedAt }).where(isDecision);
    await writeAudit(tx, {
      ...aboutDecision(actor, decision, decisionId),
      action: 'decision.deleted',
      before: { documentId, deletedAt: null },
      after: { documentId, deletedAt },
    });
  });
}

function aboutDecision(actor: Actor, { workspaceId, projectId }: Place, id: string) {
  return {
    workspaceId,
    projectId,
    actorUserId: actor.userId,
    requestId: actor.requestId,
    entityType: 'decision',
    entityId: id,
  };
}
