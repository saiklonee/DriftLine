import { and, desc, eq, gt, isNull, lt, ne, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import {
  hasCircle,
  type Access,
  type Approval,
  type Brief,
  type Meeting,
  type MergedPullRequest,
  type Plan,
  type Suggestion,
  type SuggestionList,
} from '@driftline/shared';
import { FORGOTTEN_MS } from '../../ai/read-chat.js';
import { readBrief } from '../../ai/read-brief.js';
import { writeAudit, type NewAuditEntry } from '../../audit.js';
import { user } from '../../db/auth-schema.js';
import {
  auditLog,
  documents,
  messages,
  projects,
  suggestions,
  tasks,
  workspaces,
} from '../../db/schema.js';
import { withWorkspace, type WorkspaceTx } from '../../db/withWorkspace.js';
import { HttpError } from '../../errors.js';
import { lockWorkspace, type Actor } from '../access.js';
import { findProject } from '../projects/service.js';
import { applyLink } from '../tasks/dependencies.js';
import { applyChange, applyMove, findTask } from '../tasks/service.js';
import { createDecisions } from '../documents/decisions.js';
import { askForPerson } from './ask.js';
import { aboutSuggestion, savePlan, saveReported } from './create.js';
import { createPlannedTasks, createTasks } from './planned-tasks.js';
import { proposalSchemas } from './proposal.js';

const MOST_PENDING = 100;
const MOST_DECIDED = 30;

export async function listSuggestions(
  userId: string,
  workspaceId: string,
): Promise<SuggestionList> {
  return withWorkspace(userId, workspaceId, async (tx) => {
    const pending = await findSuggestions(tx, workspaceId, true, MOST_PENDING);
    const decided = await findSuggestions(tx, workspaceId, false, MOST_DECIDED);
    return { pending, decided, isBehind: await isBehind(tx, workspaceId) };
  });
}

async function findSuggestions(
  tx: WorkspaceTx,
  workspaceId: string,
  isPending: boolean,
  limit: number,
): Promise<Suggestion[]> {
  // Two more joins to the same tables, each under its own name.
  const decider = alias(user, 'decider');
  const blocker = alias(tasks, 'blocker');
  const status = isPending ? eq(suggestions.status, 'pending') : ne(suggestions.status, 'pending');
  const rows = await tx
    .select({
      suggestion: suggestions,
      authorName: user.name,
      decidedBy: decider.name,
      messageDeletedAt: messages.deletedAt,
      documentDeletedAt: documents.deletedAt,
      task: {
        id: tasks.id,
        number: tasks.number,
        title: tasks.title,
        status: tasks.status,
        assigneeId: tasks.assigneeId,
        dueOn: tasks.dueOn,
        expectedOn: tasks.expectedOn,
      },
      waitsFor: { id: blocker.id, number: blocker.number, title: blocker.title },
    })
    .from(suggestions)
    .innerJoin(
      projects,
      and(eq(projects.workspaceId, workspaceId), eq(projects.id, suggestions.projectId)),
    )
    .innerJoin(user, eq(user.id, suggestions.createdBy))
    .leftJoin(decider, eq(decider.id, suggestions.decidedBy))
    .leftJoin(
      messages,
      and(eq(messages.workspaceId, workspaceId), eq(messages.id, suggestions.messageId)),
    )
    .leftJoin(
      documents,
      and(eq(documents.workspaceId, workspaceId), eq(documents.id, suggestions.documentId)),
    )
    .leftJoin(tasks, and(eq(tasks.workspaceId, workspaceId), eq(tasks.id, suggestions.taskId)))
    .leftJoin(
      blocker,
      and(
        eq(blocker.workspaceId, workspaceId),
        eq(sql`${blocker.id}::text`, sql`${suggestions.proposal}->>'waitsFor'`),
      ),
    )
    .where(and(eq(suggestions.workspaceId, workspaceId), isNull(projects.deletedAt), status))
    .orderBy(desc(isPending ? suggestions.createdAt : lastChangeOf), desc(suggestions.id))
    .limit(limit);

  return rows.map(({ suggestion, messageDeletedAt, documentDeletedAt, ...row }) => {
    // After the approval, the correction of a person counts, not the first proposal.
    const { kind } = suggestion;
    // Someone deleted where it comes from, so those words must not live on here.
    const isSourceGone = messageDeletedAt !== null || documentDeletedAt !== null;
    const values = suggestion.approved ?? suggestion.proposal;
    return {
      ...row,
      id: suggestion.id,
      projectId: suggestion.projectId,
      kind,
      status: suggestion.status,
      messageId: suggestion.messageId,
      documentId: suggestion.documentId,
      app: suggestion.app,
      source: isSourceGone ? null : suggestion.source,
      createdAt: suggestion.createdAt,
      decidedAt: suggestion.decidedAt,
      expectedOn: kind === 'delay' ? proposalSchemas.delay.parse(values).expectedOn : null,
      plan: kind === 'plan' ? proposalSchemas.plan.parse(values) : null,
      meeting:
        kind === 'meeting' && !isSourceGone ? proposalSchemas.meeting.parse(values) : null,
      pullRequest: kind === 'done' ? proposalSchemas.done.parse(values) : null,
    };
  });
}

const lastChangeOf = sql`coalesce(${suggestions.decidedAt}, ${suggestions.createdAt})`;

/** Is there a message that the AI should have read by now? */
async function isBehind(tx: WorkspaceTx, workspaceId: string) {
  const [forgotten] = await tx
    .select({ seq: auditLog.seq })
    .from(auditLog)
    .innerJoin(workspaces, eq(workspaces.id, auditLog.workspaceId))
    .innerJoin(
      projects,
      and(eq(projects.workspaceId, workspaceId), eq(projects.id, auditLog.projectId)),
    )
    .where(
      and(
        eq(auditLog.workspaceId, workspaceId),
        eq(auditLog.action, 'message.sent'),
        gt(auditLog.seq, projects.aiReadTo),
        lt(auditLog.createdAt, new Date(Date.now() - FORGOTTEN_MS)),
        isNull(projects.deletedAt),
        eq(workspaces.isAiEnabled, true),
      ),
    )
    .limit(1);
  return forgotten !== undefined;
}

/**
 * Applies a suggestion, with the corrections of the person who approves it. They need the
 * same rights as for doing it by hand, because it uses the same functions. The decision,
 * the change and both audit entries are saved together, or not at all.
 */
export async function approveSuggestion(
  actor: Actor,
  workspaceId: string,
  suggestionId: string,
  approval: Approval,
): Promise<void> {
  await withWorkspace(actor.userId, workspaceId, async (tx, access) => {
    await lockWorkspace(tx, workspaceId);
    const suggestion = await findPending(tx, workspaceId, suggestionId);
    if (approval.kind !== suggestion.kind) throw new HttpError(400, 'Invalid request.');
    const { projectId, taskId } = suggestion;

    let approved: Approved;
    let changes: (NewAuditEntry | null)[];
    if (approval.kind === 'plan') {
      if (hasCircle(approval.plan)) {
        throw new HttpError(400, 'Some of these tasks wait for each other forever.');
      }
      const { managerId } = await findProject(tx, workspaceId, projectId);
      const who = { ...access, userId: actor.userId, managerId };
      approved = approval.plan;
      changes = await createPlannedTasks(tx, actor, who, { workspaceId, projectId }, approval.plan);
    } else if (approval.kind === 'meeting') {
      approved = approval.meeting;
      changes = await applyMeeting(tx, access, actor, suggestion, approval.meeting);
    } else {
      const task = await findTask(tx, workspaceId, taskId!);
      if (task.status === 'done') throw new HttpError(409, 'This task is done already.');
      if (approval.kind === 'delay') {
        const { expectedOn, seen } = approval;
        if (task.dueOn !== seen.dueOn || task.expectedOn !== seen.expectedOn) {
          throw new HttpError(409, 'The dates of this task just changed. Look at them again.');
        }
        approved = { expectedOn };
        changes = [await applyChange(tx, access, actor, workspaceId, task.id, { expectedOn })];
      } else if (approval.kind === 'done') {
        approved = proposalSchemas.done.parse(suggestion.proposal);
        const move = { status: 'done', afterId: null } as const;
        changes = [await applyMove(tx, actor, workspaceId, task.id, move)];
      } else {
        const { waitsFor } = proposalSchemas.blocker.parse(suggestion.proposal);
        approved = { waitsFor };
        changes = [await applyLink(tx, actor, workspaceId, task.id, waitsFor)];
      }
    }

    await decide(tx, actor, workspaceId, suggestion, 'approved', approved, changes);
  });
}

/** Saves the decisions and creates the tasks that a person left in the lists. */
async function applyMeeting(
  tx: WorkspaceTx,
  access: Access,
  actor: Actor,
  { workspaceId, projectId, documentId, source, proposal }: typeof suggestions.$inferSelect,
  meeting: Meeting,
): Promise<NewAuditEntry[]> {
  if (meeting.decisions.length + meeting.tasks.length === 0) {
    throw new HttpError(400, 'Keep at least one decision or task.');
  }
  // The words can be corrected, but not the proof.
  const found = proposalSchemas.meeting.parse(proposal);
  const quotes = new Set([...found.decisions, ...found.tasks].map(({ quote }) => quote));
  if ([...meeting.decisions, ...meeting.tasks].some(({ quote }) => !quotes.has(quote))) {
    throw new HttpError(400, 'Invalid request.');
  }

  const { managerId } = await findProject(tx, workspaceId, projectId);
  const who = { ...access, userId: actor.userId, managerId };
  const place = { workspaceId, projectId };
  const made = await createDecisions(
    tx,
    actor,
    { ...place, documentId: documentId! },
    meeting.decisions,
  );
  if (meeting.tasks.length === 0) return made;
  const created = await createTasks(
    tx,
    actor,
    who,
    place,
    // So that people see later why this task exists.
    meeting.tasks.map(({ quote, ...task }) => ({
      ...task,
      description: `“${quote}”\nFrom the meeting “${source}”`,
    })),
  );
  return [...made, ...created.map(({ entry }) => entry)];
}

export async function refuseSuggestion(
  actor: Actor,
  workspaceId: string,
  suggestionId: string,
): Promise<void> {
  await withWorkspace(actor.userId, workspaceId, async (tx) => {
    await lockWorkspace(tx, workspaceId);
    const suggestion = await findPending(tx, workspaceId, suggestionId);
    await decide(tx, actor, workspaceId, suggestion, 'refused', null, []);
  });
}

/** The workspace is locked, so of two clicks at the same time only one gets past this. */
async function findPending(tx: WorkspaceTx, workspaceId: string, suggestionId: string) {
  const [suggestion] = await tx
    .select()
    .from(suggestions)
    .where(and(eq(suggestions.workspaceId, workspaceId), eq(suggestions.id, suggestionId)));
  if (!suggestion) throw new HttpError(404, 'Suggestion not found.');
  await findProject(tx, workspaceId, suggestion.projectId);
  if (suggestion.status !== 'pending') {
    throw new HttpError(409, 'This suggestion is not open any more.');
  }
  return suggestion;
}

type Approved = Plan | Meeting | MergedPullRequest | { expectedOn: string } | { waitsFor: string };

async function decide(
  tx: WorkspaceTx,
  actor: Actor,
  workspaceId: string,
  suggestion: typeof suggestions.$inferSelect,
  status: 'approved' | 'refused',
  approved: Approved | null,
  changes: (NewAuditEntry | null)[],
) {
  const { id: suggestionId, kind, taskId, messageId, documentId } = suggestion;
  const app = suggestion.app ?? undefined; // Left out of the history when there is none.
  await tx
    .update(suggestions)
    .set({ status, approved, decidedBy: actor.userId, decidedAt: new Date() })
    .where(and(eq(suggestions.workspaceId, workspaceId), eq(suggestions.id, suggestionId)));
  // New tasks and decisions have an entry each, so the number of them is enough here.
  let inHistory: object | null = approved;
  if (approved && 'tasks' in approved) {
    inHistory = { taskCount: approved.tasks.length };
    if ('decisions' in approved) {
      inHistory = { ...inHistory, documentId, decisionCount: approved.decisions.length };
    }
  }
  await writeAudit(
    tx,
    {
      ...aboutSuggestion(actor, workspaceId, suggestion),
      action: `suggestion.${status}`,
      before: { kind, app, status: 'pending' },
      after: { kind, app, status, taskId, messageId, ...inHistory },
    },
    // Each change says which suggestion it comes from, so it can be followed back.
    ...changes
      .filter((change) => change !== null)
      .map((change) => ({ ...change, after: { ...(change.after as object), suggestionId } })),
  );
}

/** A connected app reports a delay for a person. Like all others, it only becomes a card. */
export async function reportDelay(
  actor: Actor,
  workspaceId: string,
  taskId: string,
  report: { app: string; reason: string; expectedOn: string },
): Promise<void> {
  await withWorkspace(actor.userId, workspaceId, async (tx) => {
    await lockWorkspace(tx, workspaceId);
    const { projectId, status, expectedOn } = await findTask(tx, workspaceId, taskId);
    if (status === 'done') throw new HttpError(409, 'This task is done already.');
    if (report.expectedOn === expectedOn) {
      throw new HttpError(409, 'The task has this expected finish already.');
    }
    const place = { workspaceId, projectId };
    const [first, ...rest] = await saveReported(tx, actor, place, { taskId, ...report });
    if (!first) throw new HttpError(409, 'The same suggestion already waits for a decision.');
    await writeAudit(tx, first, ...rest);
  });
}

/** Asks the AI for a plan, and saves it as a suggestion. It creates no tasks yet. */
export async function makePlan(
  actor: Actor,
  workspaceId: string,
  projectId: string,
  brief: Brief,
): Promise<string> {
  const plan = await askForPerson(
    actor,
    workspaceId,
    (tx) => findProject(tx, workspaceId, projectId),
    (_project, people) => readBrief(brief, people),
  );
  if (plan.tasks.length === 0) {
    throw new HttpError(422, 'There is no work in this text. Describe what has to be done.');
  }

  return withWorkspace(actor.userId, workspaceId, async (tx) => {
    await lockWorkspace(tx, workspaceId);
    await findProject(tx, workspaceId, projectId);
    const place = { workspaceId, projectId };
    const { id, entries } = await savePlan(tx, actor, place, brief.brief, plan);
    const [first, ...rest] = entries;
    await writeAudit(tx, first!, ...rest);
    return id;
  });
}
