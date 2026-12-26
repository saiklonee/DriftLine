import { and, asc, desc, eq, gt, isNull, lt, ne, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import {
  hasCircle,
  type Approval,
  type Brief,
  type Plan,
  type Suggestion,
  type SuggestionList,
} from '@driftline/shared';
import { AiDownError } from '../../ai/provider.js';
import { FORGOTTEN_MS } from '../../ai/read-chat.js';
import { readBrief } from '../../ai/read-brief.js';
import { giveCallBack, takeCall } from '../../ai/usage.js';
import { writeAudit, type NewAuditEntry } from '../../audit.js';
import { user } from '../../db/auth-schema.js';
import {
  auditLog,
  messages,
  projects,
  suggestions,
  tasks,
  workspaceMembers,
  workspaces,
} from '../../db/schema.js';
import { withWorkspace, type WorkspaceTx } from '../../db/withWorkspace.js';
import { HttpError } from '../../errors.js';
import { lockWorkspace, type Actor } from '../access.js';
import { findProject } from '../projects/service.js';
import { applyLink } from '../tasks/dependencies.js';
import { applyChange, findTask } from '../tasks/service.js';
import { aboutSuggestion, savePlan } from './create.js';
import { createPlannedTasks } from './planned-tasks.js';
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

  return rows.map(({ suggestion, messageDeletedAt, ...row }) => {
    // After the approval, the correction of a person counts, not the first proposal.
    const { kind } = suggestion;
    const values = suggestion.approved ?? suggestion.proposal;
    return {
      ...row,
      id: suggestion.id,
      projectId: suggestion.projectId,
      kind,
      status: suggestion.status,
      messageId: suggestion.messageId,
      // Someone deleted the message, so its words must not live on here.
      source: messageDeletedAt ? null : suggestion.source,
      createdAt: suggestion.createdAt,
      decidedAt: suggestion.decidedAt,
      expectedOn: kind === 'delay' ? proposalSchemas.delay.parse(values).expectedOn : null,
      plan: kind === 'plan' ? proposalSchemas.plan.parse(values) : null,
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
      } else {
        const { waitsFor } = proposalSchemas.blocker.parse(suggestion.proposal);
        approved = { waitsFor };
        changes = [await applyLink(tx, actor, workspaceId, task.id, waitsFor)];
      }
    }

    await decide(tx, actor, workspaceId, suggestion, 'approved', approved, changes);
  });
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

type Approved = Plan | { expectedOn: string } | { waitsFor: string };

async function decide(
  tx: WorkspaceTx,
  actor: Actor,
  workspaceId: string,
  suggestion: typeof suggestions.$inferSelect,
  status: 'approved' | 'refused',
  approved: Approved | null,
  changes: (NewAuditEntry | null)[],
) {
  const { id: suggestionId, kind, taskId, messageId } = suggestion;
  await tx
    .update(suggestions)
    .set({ status, approved, decidedBy: actor.userId, decidedAt: new Date() })
    .where(and(eq(suggestions.workspaceId, workspaceId), eq(suggestions.id, suggestionId)));
  // The new tasks of a plan have an entry each, so the number of them is enough here.
  const inHistory =
    approved && 'tasks' in approved ? { taskCount: approved.tasks.length } : approved;
  await writeAudit(
    tx,
    {
      ...aboutSuggestion(actor, workspaceId, suggestion),
      action: `suggestion.${status}`,
      before: { kind, status: 'pending' },
      after: { kind, status, taskId, messageId, ...inHistory },
    },
    // Each change says which suggestion it comes from, so it can be followed back.
    ...changes
      .filter((change) => change !== null)
      .map((change) => ({ ...change, after: { ...(change.after as object), suggestionId } })),
  );
}

/** Asks the AI for a plan, and saves it as a suggestion. It creates no tasks yet. */
export async function makePlan(
  actor: Actor,
  workspaceId: string,
  projectId: string,
  brief: Brief,
): Promise<string> {
  const people = await withWorkspace(actor.userId, workspaceId, async (tx) => {
    const { isAiEnabled } = await lockWorkspace(tx, workspaceId);
    await findProject(tx, workspaceId, projectId);
    if (!isAiEnabled) {
      throw new HttpError(409, 'The AI is off. The owner can turn it on in the settings.');
    }
    if (!(await takeCall(tx, workspaceId))) {
      throw new HttpError(429, 'The AI has done enough for this workspace today. Try again tomorrow.');
    }
    return tx
      .select({
        userId: workspaceMembers.userId,
        name: user.name,
        jobTitle: workspaceMembers.jobTitle,
      })
      .from(workspaceMembers)
      .innerJoin(user, eq(user.id, workspaceMembers.userId))
      .where(eq(workspaceMembers.workspaceId, workspaceId))
      .orderBy(asc(workspaceMembers.createdAt));
  });

  // No transaction is open while we wait for the AI. See ai/read-chat.ts.
  let plan;
  try {
    plan = await readBrief(brief, people);
  } catch (error) {
    if (error instanceof AiDownError && !error.isAnswered) {
      await withWorkspace(actor.userId, workspaceId, (tx) => giveCallBack(tx, workspaceId));
    }
    throw error;
  }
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
