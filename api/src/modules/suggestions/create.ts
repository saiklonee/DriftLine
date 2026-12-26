import { and, eq, inArray, or, sql } from 'drizzle-orm';
import type { Meeting, MergedPullRequest, Plan, SuggestionStatus } from '@driftline/shared';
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

/** Saves one thing that the AI found in the chat. */
export function saveFound(
  tx: WorkspaceTx,
  actor: Actor,
  place: Place,
  { messageId, taskId, quote, proposal: { kind, ...proposal } }: Found,
  authorId: string,
): Promise<NewAuditEntry[]> {
  return saveAboutTask(tx, actor, {
    ...place,
    kind,
    taskId,
    messageId,
    source: quote,
    proposal,
    createdBy: authorId,
  });
}

/** Saves a delay that a connected app reported for a person. */
export function saveReported(
  tx: WorkspaceTx,
  actor: Actor,
  place: Place,
  { taskId, app, reason, expectedOn }: Record<'taskId' | 'app' | 'reason' | 'expectedOn', string>,
): Promise<NewAuditEntry[]> {
  return saveAboutTask(tx, actor, {
    ...place,
    kind: 'delay',
    taskId,
    app,
    source: reason,
    proposal: { expectedOn },
    createdBy: actor.userId,
  });
}

/** Adds a card about one task, and closes an older one about the same. */
async function saveAboutTask(
  tx: WorkspaceTx,
  actor: Actor,
  suggestion: typeof suggestions.$inferInsert & {
    kind: 'delay' | 'blocker';
    taskId: string;
    proposal: object;
  },
): Promise<NewAuditEntry[]> {
  const { workspaceId, projectId, kind, taskId, messageId, app, proposal } = suggestion;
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
    .values(suggestion)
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
      after: { kind, taskId, messageId, app, ...proposal },
    },
    ...(await close(tx, actor, workspaceId, 'replaced', inArray(suggestions.id, outdated))),
  ];
}

/** Trying again with a better brief replaces your own last try. */
export function savePlan(
  tx: WorkspaceTx,
  actor: Actor,
  place: Place,
  brief: string,
  plan: Plan,
): Promise<Saved> {
  const isLastTry = and(
    eq(suggestions.projectId, place.projectId),
    eq(suggestions.kind, 'plan'),
    eq(suggestions.createdBy, actor.userId),
  );
  const suggestion = { ...place, kind: 'plan' as const, source: brief, proposal: plan };
  return saveInstead(tx, actor, isLastTry, suggestion, { taskCount: plan.tasks.length });
}

/** Reading the same transcript again replaces what was found before, whoever asked for it. */
export function saveMeeting(
  tx: WorkspaceTx,
  actor: Actor,
  place: Place,
  { documentId, title }: { documentId: string; title: string },
  meeting: Meeting,
): Promise<Saved> {
  const isSameMeeting = eq(suggestions.documentId, documentId);
  const suggestion = {
    ...place,
    kind: 'meeting' as const,
    documentId,
    source: title,
    proposal: meeting,
  };
  return saveInstead(tx, actor, isSameMeeting, suggestion, {
    documentId,
    decisionCount: meeting.decisions.length,
    taskCount: meeting.tasks.length,
  });
}

/** GitHub says that the work is merged. Newer news about the same task replaces older. */
export function saveDone(
  tx: WorkspaceTx,
  actor: Actor,
  place: Place,
  taskId: string,
  { title, repository, number, url }: MergedPullRequest & { title: string },
): Promise<Saved> {
  const isSameThing = and(eq(suggestions.taskId, taskId), eq(suggestions.kind, 'done'));
  const suggestion = {
    ...place,
    kind: 'done' as const,
    taskId,
    source: title,
    proposal: { repository, number, url },
  };
  return saveInstead(tx, actor, isSameThing, suggestion, { taskId, repository, number });
}

type Saved = { id: string; entries: NewAuditEntry[] };

/** Closes the pending ones that `outdated` finds, and saves the new one. */
async function saveInstead(
  tx: WorkspaceTx,
  actor: Actor,
  outdated: ReturnType<typeof and>,
  suggestion: Omit<typeof suggestions.$inferInsert, 'createdBy'>,
  inHistory: object,
): Promise<Saved> {
  const { workspaceId, kind } = suggestion;
  const replaced = await close(tx, actor, workspaceId, 'replaced', outdated);
  const [saved] = await tx
    .insert(suggestions)
    .values({ ...suggestion, createdBy: actor.userId })
    .returning({ id: suggestions.id, projectId: suggestions.projectId });
  const created: NewAuditEntry = {
    ...aboutSuggestion(actor, workspaceId, saved!),
    action: 'suggestion.created',
    after: { kind, ...inHistory },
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

/** The transcript is deleted, with everything that was found in it. */
export function withdrawFromDocument(
  tx: WorkspaceTx,
  actor: Actor,
  workspaceId: string,
  documentId: string,
) {
  return close(tx, actor, workspaceId, 'withdrawn', eq(suggestions.documentId, documentId));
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
    .returning({
      id: suggestions.id,
      projectId: suggestions.projectId,
      kind: suggestions.kind,
      app: suggestions.app,
    });
  return closed.map(({ kind, app, ...suggestion }) => ({
    ...aboutSuggestion(actor, workspaceId, suggestion),
    action: `suggestion.${status}` as const,
    before: { kind, app: app ?? undefined, status: 'pending' },
    after: { kind, status },
  }));
}
