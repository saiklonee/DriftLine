import { and, eq, inArray, or, sql } from 'drizzle-orm';
import type { Plan, SuggestionStatus } from '@driftline/shared';
import type { NewAuditEntry } from '../../audit.js';
import type { Found } from '../../ai/find-delays.js';
import { suggestions } from '../../db/schema.js';
import type { WorkspaceTx } from '../../db/withWorkspace.js';
import type { Actor } from '../access.js';

// Adding suggestions, and closing the ones that make no sense any more. These functions
// work inside the transaction of the caller, and give back what belongs in the audit log.

type Place = { workspaceId: string; projectId: string };
type About = { id: string; projectId: string };

export function aboutSuggestion(actor: Actor, workspaceId: string, suggestion: About) {
  return {
    workspaceId,
    projectId: suggestion.projectId,
    actorUserId: actor.userId,
    requestId: actor.requestId,
    entityType: 'suggestion',
    entityId: suggestion.id,
  };
}

/** Saves one thing that the AI found in the chat, and closes an older one about the same. */
export async function saveFound(
  tx: WorkspaceTx,
  actor: Actor,
  { workspaceId, projectId }: Place,
  { messageId, taskId, quote, proposal: { kind, ...proposal } }: Found,
  authorId: string,
): Promise<NewAuditEntry[]> {
  const isSameThing = and(
    eq(suggestions.projectId, projectId),
    eq(suggestions.taskId, taskId),
    eq(suggestions.kind, kind),
  );
  const samePending = await tx
    .select({ id: suggestions.id, projectId: suggestions.projectId, proposal: suggestions.proposal })
    .from(suggestions)
    .where(
      and(eq(suggestions.workspaceId, workspaceId), eq(suggestions.status, 'pending'), isSameThing),
    );
  // Two people said the same. One card is enough.
  const isKnown = samePending.some(
    (other) => JSON.stringify(other.proposal) === JSON.stringify(proposal),
  );
  if (isKnown) return [];

  const [saved] = await tx
    .insert(suggestions)
    .values({
      workspaceId,
      projectId,
      kind,
      taskId,
      messageId,
      source: quote,
      proposal,
      createdBy: authorId,
    })
    // The rule against doubles: one message, one task, one kind.
    .onConflictDoNothing()
    .returning({ id: suggestions.id, projectId: suggestions.projectId });
  if (!saved) return [];

  // A new day for the same task makes the old card wrong. A task can wait for several
  // others, so a second blocker replaces nothing.
  const outdated = kind === 'delay' ? samePending.map((other) => other.id) : [];
  return [
    {
      ...aboutSuggestion(actor, workspaceId, saved),
      action: 'suggestion.created',
      // Without the words of the message, because it can be deleted. The suggestion's own
      // row has them, and nobody can change them there.
      after: { kind, taskId, messageId, ...proposal },
    },
    ...(await close(tx, actor, workspaceId, 'replaced', inArray(suggestions.id, outdated))),
  ];
}

export async function savePlan(
  tx: WorkspaceTx,
  actor: Actor,
  { workspaceId, projectId }: Place,
  brief: string,
  plan: Plan,
): Promise<{ id: string; entries: NewAuditEntry[] }> {
  // Trying again with a better brief replaces your own last try.
  const replaced = await close(
    tx,
    actor,
    workspaceId,
    'replaced',
    and(
      eq(suggestions.projectId, projectId),
      eq(suggestions.kind, 'plan'),
      eq(suggestions.createdBy, actor.userId),
    ),
  );
  const [saved] = await tx
    .insert(suggestions)
    .values({
      workspaceId,
      projectId,
      kind: 'plan',
      source: brief,
      proposal: plan,
      createdBy: actor.userId,
    })
    .returning({ id: suggestions.id, projectId: suggestions.projectId });
  const created: NewAuditEntry = {
    ...aboutSuggestion(actor, workspaceId, saved!),
    action: 'suggestion.created',
    after: { kind: 'plan', taskCount: plan.tasks.length },
  };
  return { id: saved!.id, entries: [created, ...replaced] };
}

/** The message is deleted, so nobody can check any more what the suggestion was made of. */
export function withdrawFromMessage(
  tx: WorkspaceTx,
  actor: Actor,
  workspaceId: string,
  messageId: string,
) {
  return close(tx, actor, workspaceId, 'withdrawn', eq(suggestions.messageId, messageId));
}

/** The task is deleted, or the task that it should wait for. */
export function withdrawFromTask(
  tx: WorkspaceTx,
  actor: Actor,
  workspaceId: string,
  taskId: string,
) {
  const isAboutTask = or(
    eq(suggestions.taskId, taskId),
    eq(sql`${suggestions.proposal}->>'waitsFor'`, taskId),
  );
  return close(tx, actor, workspaceId, 'withdrawn', isAboutTask);
}

/** Closes pending suggestions without a decision of a person. */
async function close(
  tx: WorkspaceTx,
  actor: Actor,
  workspaceId: string,
  status: Extract<SuggestionStatus, 'replaced' | 'withdrawn'>,
  which: ReturnType<typeof and>,
): Promise<NewAuditEntry[]> {
  const closed = await tx
    .update(suggestions)
    .set({ status })
    .where(and(eq(suggestions.workspaceId, workspaceId), eq(suggestions.status, 'pending'), which))
    .returning({ id: suggestions.id, projectId: suggestions.projectId, kind: suggestions.kind });
  return closed.map(({ kind, ...suggestion }) => ({
    ...aboutSuggestion(actor, workspaceId, suggestion),
    action: `suggestion.${status}` as const,
    before: { kind, status: 'pending' },
    after: { kind, status },
  }));
}
