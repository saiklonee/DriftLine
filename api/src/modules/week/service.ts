import { and, asc, desc, eq, gte, inArray, isNull, lt, sql } from 'drizzle-orm';
import {
  addDays,
  forecastTasks,
  type ProjectWeek,
  type WeekQuery,
} from '@driftline/shared';
import { user } from '../../db/auth-schema.js';
import { auditLog, decisions, projects, tasks } from '../../db/schema.js';
import { withWorkspace, type WorkspaceTx } from '../../db/withWorkspace.js';
import { findOpenTasks } from '../tasks/open-tasks.js';
import { finishOf, rewind, type TaskEntry } from './rewind.js';

/**
 * What happened between two moments. The audit log has every change, so each task can be
 * turned back to how it was at the start and at the end of the week, and compared.
 */
export async function readWeek(
  userId: string,
  workspaceId: string,
  { from, to, today }: WeekQuery,
): Promise<ProjectWeek[]> {
  const { changed, open, made, names, projectIds } = await withWorkspace(
    userId,
    workspaceId,
    async (tx) => ({
      changed: await findChangedTasks(tx, workspaceId, from),
      open: await findOpenTasks(tx, workspaceId),
      made: await findDecisions(tx, workspaceId, from, to),
      names: await findNames(tx, workspaceId),
      projectIds: await findProjectIds(tx, workspaceId),
    }),
  );

  // "Late" and "next" are about now, so an older week does not have them.
  const isNow = to > new Date();
  const nextWeek = addDays(today, 7);
  const weeks = projectIds.map((projectId): ProjectWeek => {
    const week: ProjectWeek = {
      projectId,
      addedCount: 0,
      finished: [],
      moved: [],
      decisions: made
        .filter((decision) => decision.projectId === projectId)
        .map(({ text, documentId }) => ({ text, documentId })),
      late: [],
      next: [],
    };
    const inList = (task: { number: number; title: string; assigneeId: string | null }) => ({
      number: task.number,
      title: task.title,
      assigneeName: (task.assigneeId && names.get(task.assigneeId)) || null,
    });

    for (const { task, entries } of changed) {
      if (task.projectId !== projectId) continue;
      const end = rewind(task, entries, to);
      if (!end) continue; // Added after this week.
      const start = rewind(task, entries, from);
      if (!start) week.addedCount += 1;
      if (end.status === 'done') {
        if (start?.status !== 'done') week.finished.push(inList(task));
        continue;
      }
      const [fromDay, toDay] = [start && finishOf(start), finishOf(end)];
      if (fromDay && toDay && toDay > fromDay) week.moved.push({ ...inList(task), fromDay, toDay });
    }

    if (isNow) {
      const inProject = open.filter((task) => task.projectId === projectId);
      const forecasts = forecastTasks(inProject, today);
      for (const task of inProject) {
        const { daysLate } = forecasts.get(task.id)!;
        if (daysLate > 0) week.late.push({ ...inList(task), daysLate });
        else if (task.dueOn !== null && task.dueOn <= nextWeek) {
          week.next.push({ ...inList(task), dueOn: task.dueOn });
        }
      }
      week.late.sort((one, other) => other.daysLate - one.daysLate);
    }
    return week;
  });
  return weeks.filter(
    ({ addedCount, finished, moved, decisions: decided, late, next }) =>
      addedCount + finished.length + moved.length + decided.length + late.length + next.length > 0,
  );
}

/** The tasks that changed since then, each with its changes, the newest one first. */
async function findChangedTasks(tx: WorkspaceTx, workspaceId: string, since: Date) {
  const rows = await tx
    .select({
      taskId: auditLog.entityId,
      action: auditLog.action,
      before: auditLog.before,
      createdAt: auditLog.createdAt,
    })
    .from(auditLog)
    .where(
      and(
        eq(auditLog.workspaceId, workspaceId),
        inArray(auditLog.action, ['task.created', 'task.changed', 'task.moved']),
        gte(auditLog.createdAt, since),
      ),
    )
    .orderBy(desc(auditLog.createdAt), desc(sql`coalesce(${auditLog.seq}, 0)`));
  const entries = new Map<string, TaskEntry[]>();
  for (const { taskId, ...entry } of rows) {
    const list = entries.get(taskId);
    if (list) list.push(entry);
    else entries.set(taskId, [entry]);
  }
  if (entries.size === 0) return [];

  const changed = await tx
    .select({
      id: tasks.id,
      projectId: tasks.projectId,
      number: tasks.number,
      title: tasks.title,
      status: tasks.status,
      assigneeId: tasks.assigneeId,
      dueOn: tasks.dueOn,
      expectedOn: tasks.expectedOn,
    })
    .from(tasks)
    .where(
      and(
        eq(tasks.workspaceId, workspaceId),
        inArray(tasks.id, [...entries.keys()]),
        isNull(tasks.deletedAt),
      ),
    )
    .orderBy(asc(tasks.number));
  return changed.map((task) => ({ task, entries: entries.get(task.id)! }));
}

function findDecisions(tx: WorkspaceTx, workspaceId: string, from: Date, to: Date) {
  return tx
    .select({
      projectId: decisions.projectId,
      documentId: decisions.documentId,
      text: decisions.text,
    })
    .from(decisions)
    .where(
      and(
        eq(decisions.workspaceId, workspaceId),
        isNull(decisions.deletedAt),
        gte(decisions.createdAt, from),
        lt(decisions.createdAt, to),
      ),
    )
    .orderBy(asc(decisions.createdAt), asc(decisions.id));
}

/** Everyone who has a task, also people who have left the workspace. */
async function findNames(tx: WorkspaceTx, workspaceId: string) {
  const rows = await tx
    .selectDistinct({ id: user.id, name: user.name })
    .from(tasks)
    .innerJoin(user, eq(user.id, tasks.assigneeId))
    .where(eq(tasks.workspaceId, workspaceId));
  return new Map(rows.map(({ id, name }) => [id, name]));
}

async function findProjectIds(tx: WorkspaceTx, workspaceId: string) {
  const rows = await tx
    .select({ id: projects.id })
    .from(projects)
    .where(and(eq(projects.workspaceId, workspaceId), isNull(projects.deletedAt)))
    .orderBy(asc(projects.name), asc(projects.id));
  return rows.map(({ id }) => id);
}
