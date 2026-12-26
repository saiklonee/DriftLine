import { and, asc, count, desc, eq, ilike, isNull, max, ne, or, sql } from 'drizzle-orm';
import {
  canChangeAssignee,
  type Access,
  type FoundTask,
  type NewTask,
  type Task,
  type TaskChange,
  type TaskMove,
} from '@driftline/shared';
import { writeAudit, type NewAuditEntry } from '../../audit.js';
import { comments, projects, taskDependencies, tasks } from '../../db/schema.js';
import { withWorkspace, type WorkspaceTx } from '../../db/withWorkspace.js';
import { HttpError } from '../../errors.js';
import { lockWorkspace, nameOfMember, type Actor } from '../access.js';
import { findProject } from '../projects/service.js';
import { withdrawFromTask } from '../suggestions/create.js';
import { positionBetween } from './position.js';

const MOST_FOUND = 8;

const taskFields = {
  id: tasks.id,
  projectId: tasks.projectId,
  number: tasks.number,
  title: tasks.title,
  description: tasks.description,
  status: tasks.status,
  assigneeId: tasks.assigneeId,
  startOn: tasks.startOn,
  dueOn: tasks.dueOn,
  expectedOn: tasks.expectedOn,
};

/** All tasks of a project, with what they wait for, in the order of the board. */
export async function listTasks(
  userId: string,
  workspaceId: string,
  projectId: string,
): Promise<Task[]> {
  return withWorkspace(userId, workspaceId, async (tx) => {
    await findProject(tx, workspaceId, projectId);
    const links = tx
      .select({
        taskId: taskDependencies.taskId,
        waitsFor: sql<string[]>`array_agg(${taskDependencies.dependsOnId})`.as('waits_for'),
      })
      .from(taskDependencies)
      .where(
        and(
          eq(taskDependencies.workspaceId, workspaceId),
          eq(taskDependencies.projectId, projectId),
        ),
      )
      .groupBy(taskDependencies.taskId)
      .as('links');
    const talk = tx
      .select({ taskId: comments.taskId, commentCount: count().as('comment_count') })
      .from(comments)
      .where(and(eq(comments.workspaceId, workspaceId), isNull(comments.deletedAt)))
      .groupBy(comments.taskId)
      .as('talk');

    const rows = await tx
      .select({ ...taskFields, waitsFor: links.waitsFor, commentCount: talk.commentCount })
      .from(tasks)
      .leftJoin(links, eq(links.taskId, tasks.id))
      .leftJoin(talk, eq(talk.taskId, tasks.id))
      .where(
        and(
          eq(tasks.workspaceId, workspaceId),
          eq(tasks.projectId, projectId),
          isNull(tasks.deletedAt),
        ),
      )
      .orderBy(asc(tasks.position), asc(tasks.id));
    return rows.map((row) => ({
      ...row,
      waitsFor: row.waitsFor ?? [],
      commentCount: row.commentCount ?? 0,
    }));
  });
}

/** Finds tasks in the whole workspace by a part of their title, or by "#12". */
export async function searchTasks(
  userId: string,
  workspaceId: string,
  text: string,
): Promise<FoundTask[]> {
  const number = /^#?(\d{1,6})$/.exec(text)?.[1];
  // % and _ mean "anything" in LIKE. Here they must mean themselves.
  const pattern = `%${text.replace(/[\\%_]/g, '\\$&')}%`;
  return withWorkspace(userId, workspaceId, (tx) =>
    tx
      .select({
        id: tasks.id,
        number: tasks.number,
        title: tasks.title,
        status: tasks.status,
        projectName: projects.name,
        projectSlug: projects.slug,
      })
      .from(tasks)
      .innerJoin(
        projects,
        and(eq(projects.workspaceId, tasks.workspaceId), eq(projects.id, tasks.projectId)),
      )
      .where(
        and(
          eq(tasks.workspaceId, workspaceId),
          isNull(tasks.deletedAt),
          isNull(projects.deletedAt),
          or(
            ilike(tasks.title, pattern),
            number ? eq(tasks.number, Number(number)) : undefined,
          ),
        ),
      )
      // Open tasks first, then the ones that changed last.
      .orderBy(asc(eq(tasks.status, 'done')), desc(tasks.updatedAt))
      .limit(MOST_FOUND),
  );
}

export async function createTask(
  actor: Actor,
  workspaceId: string,
  projectId: string,
  { title, status }: NewTask,
): Promise<Task> {
  return withWorkspace(actor.userId, workspaceId, async (tx) => {
    await lockWorkspace(tx, workspaceId);
    await findProject(tx, workspaceId, projectId);
    const [project] = await tx
      .update(projects)
      .set({ nextTaskNumber: sql`${projects.nextTaskNumber} + 1` })
      .where(and(eq(projects.workspaceId, workspaceId), eq(projects.id, projectId)))
      .returning({ next: projects.nextTaskNumber });
    const [last] = await tx
      .select({ position: max(tasks.position) })
      .from(tasks)
      .where(inColumn(workspaceId, projectId, status));

    const [task] = await tx
      .insert(tasks)
      .values({
        workspaceId,
        projectId,
        number: project!.next - 1,
        title,
        status,
        position: positionBetween(last?.position ?? undefined)!,
        createdBy: actor.userId,
      })
      .returning(taskFields);
    await writeAudit(tx, {
      ...aboutTask(actor, workspaceId, task!),
      action: 'task.created',
      after: { number: task!.number, title, status },
    });
    return { ...task!, waitsFor: [], commentCount: 0 };
  });
}

/** Saves the fields that were sent. Status is not one of them: see moveTask. */
export async function changeTask(
  actor: Actor,
  workspaceId: string,
  taskId: string,
  change: TaskChange,
): Promise<void> {
  await withWorkspace(actor.userId, workspaceId, async (tx, access) => {
    await lockWorkspace(tx, workspaceId);
    const entry = await applyChange(tx, access, actor, workspaceId, taskId, change);
    if (entry) await writeAudit(tx, entry);
  });
}

/**
 * The work of changeTask, for a transaction that has more to do: approving a suggestion
 * uses it too, so both follow the same rules. The caller has locked the workspace, and
 * must save the audit entry. Null means that nothing was different.
 */
export async function applyChange(
  tx: WorkspaceTx,
  access: Access,
  actor: Actor,
  workspaceId: string,
  taskId: string,
  change: TaskChange,
): Promise<NewAuditEntry | null> {
  const task = await findTask(tx, workspaceId, taskId);

  // Only what is really different, so the history has no empty entries.
  const fields = (Object.keys(change) as (keyof TaskChange)[]).filter(
    (field) => change[field] !== undefined && change[field] !== task[field],
  );
  if (fields.length === 0) return null;
  const before = Object.fromEntries(fields.map((field) => [field, task[field]]));
  const after = Object.fromEntries(fields.map((field) => [field, change[field]]));

  // One of the two dates may be an old one, so check them together. Dates written
  // as 2027-01-31 sort as text.
  const { startOn, dueOn } = { ...task, ...after };
  if (startOn && dueOn && dueOn < startOn) {
    throw new HttpError(400, 'The due date is before the start date.');
  }
  if (fields.includes('assigneeId')) {
    const { managerId } = await findProject(tx, workspaceId, task.projectId);
    const who = { ...access, userId: actor.userId, managerId };
    if (!canChangeAssignee(who, task.assigneeId, change.assigneeId ?? null)) {
      throw new HttpError(
        403,
        'You cannot assign the tasks of this project to others. You can take a task that nobody has, or give up your own.',
      );
    }
    // Names too, so the history can still be read when the person has left.
    before.assignee = await nameOfMember(tx, workspaceId, task.assigneeId);
    after.assignee = await nameOfMember(tx, workspaceId, change.assigneeId ?? null);
  }

  await tx
    .update(tasks)
    .set({ ...pick(change, fields), updatedAt: new Date() })
    .where(isTask(workspaceId, taskId));
  return { ...aboutTask(actor, workspaceId, task), action: 'task.changed', before, after };
}

/** Puts a task in a column, right below `afterId`, or at the top. */
export async function moveTask(
  actor: Actor,
  workspaceId: string,
  taskId: string,
  move: TaskMove,
): Promise<void> {
  await withWorkspace(actor.userId, workspaceId, async (tx) => {
    await lockWorkspace(tx, workspaceId);
    const entry = await applyMove(tx, actor, workspaceId, taskId, move);
    if (entry) await writeAudit(tx, entry);
  });
}

/** The work of moveTask, for approving a suggestion too. It works like applyChange. */
export async function applyMove(
  tx: WorkspaceTx,
  actor: Actor,
  workspaceId: string,
  taskId: string,
  { status, afterId }: TaskMove,
): Promise<NewAuditEntry | null> {
  const task = await findTask(tx, workspaceId, taskId);
  const others = await tx
    .select({ id: tasks.id, position: tasks.position })
    .from(tasks)
    .where(and(inColumn(workspaceId, task.projectId, status), ne(tasks.id, taskId)))
    .orderBy(asc(tasks.position), asc(tasks.id));

  const place = afterId === null ? 0 : others.findIndex((other) => other.id === afterId) + 1;
  if (afterId !== null && place === 0) {
    throw new HttpError(409, 'Someone just changed this column. Try again.');
  }
  const above = others[place - 1]?.position;
  const below = others[place]?.position;
  const isThere =
    task.status === status &&
    (above === undefined || task.position > above) &&
    (below === undefined || task.position < below);
  if (isThere) return null;

  let position = positionBetween(above, below);
  if (position === null) {
    const order = others.map((other) => other.id);
    order.splice(place, 0, taskId);
    await numberAgain(tx, workspaceId, order);
    position = place + 1;
  }
  await tx
    .update(tasks)
    .set({ status, position, updatedAt: new Date() })
    .where(isTask(workspaceId, taskId));
  return {
    ...aboutTask(actor, workspaceId, task),
    action: 'task.moved',
    before: { status: task.status, position: task.position },
    after: { status, position },
  };
}

/** Hides the task, but keeps its row and its history. Nothing waits for it any more. */
export async function deleteTask(
  actor: Actor,
  workspaceId: string,
  taskId: string,
): Promise<void> {
  await withWorkspace(actor.userId, workspaceId, async (tx) => {
    await lockWorkspace(tx, workspaceId);
    const task = await findTask(tx, workspaceId, taskId);
    const removedLinks = await tx
      .delete(taskDependencies)
      .where(
        and(
          eq(taskDependencies.workspaceId, workspaceId),
          or(eq(taskDependencies.taskId, taskId), eq(taskDependencies.dependsOnId, taskId)),
        ),
      )
      .returning({ taskId: taskDependencies.taskId, dependsOnId: taskDependencies.dependsOnId });
    const deletedAt = new Date();
    await tx.update(tasks).set({ deletedAt }).where(isTask(workspaceId, taskId));
    await writeAudit(
      tx,
      {
        ...aboutTask(actor, workspaceId, task),
        action: 'task.deleted',
        before: { deletedAt: null, links: removedLinks },
        after: { deletedAt, links: [] },
      },
      ...(await withdrawFromTask(tx, actor, workspaceId, taskId)),
    );
  });
}

/** Finds a task that is not deleted, in a project that is not deleted either. */
export async function findTask(tx: WorkspaceTx, workspaceId: string, taskId: string) {
  const [found] = await tx
    .select({ task: tasks })
    .from(tasks)
    .innerJoin(
      projects,
      and(eq(projects.workspaceId, tasks.workspaceId), eq(projects.id, tasks.projectId)),
    )
    .where(
      and(isTask(workspaceId, taskId), isNull(tasks.deletedAt), isNull(projects.deletedAt)),
    );
  if (!found) throw new HttpError(404, 'Task not found.');
  return found.task;
}

/** The parts that every audit row about a task has. */
export function aboutTask(
  actor: Actor,
  workspaceId: string,
  task: { id: string; projectId: string },
) {
  return {
    workspaceId,
    projectId: task.projectId,
    actorUserId: actor.userId,
    requestId: actor.requestId,
    entityType: 'task',
    entityId: task.id,
  };
}

function isTask(workspaceId: string, taskId: string) {
  return and(eq(tasks.workspaceId, workspaceId), eq(tasks.id, taskId));
}

function inColumn(workspaceId: string, projectId: string, status: Task['status']) {
  return and(
    eq(tasks.workspaceId, workspaceId),
    eq(tasks.projectId, projectId),
    eq(tasks.status, status),
    isNull(tasks.deletedAt),
  );
}

/** Gives a whole column the positions 1, 2, 3 in the order of `ids`. */
async function numberAgain(tx: WorkspaceTx, workspaceId: string, ids: string[]) {
  await tx.execute(sql`
    UPDATE tasks SET position = list.place
    FROM unnest(${sql.param(ids)}::uuid[]) WITH ORDINALITY AS list (id, place)
    WHERE tasks.id = list.id AND tasks.workspace_id = ${workspaceId}
  `);
}

function pick(change: TaskChange, fields: (keyof TaskChange)[]): TaskChange {
  return Object.fromEntries(fields.map((field) => [field, change[field]]));
}
