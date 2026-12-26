import { and, eq, isNull, max, sql } from 'drizzle-orm';
import { canChangeAssignee, planDates, type Assigner, type Plan } from '@driftline/shared';
import type { NewAuditEntry } from '../../audit.js';
import { projects, taskDependencies, tasks } from '../../db/schema.js';
import type { WorkspaceTx } from '../../db/withWorkspace.js';
import { HttpError } from '../../errors.js';
import { nameOfMember, type Actor } from '../access.js';
import { aboutTask } from '../tasks/service.js';

type Place = { workspaceId: string; projectId: string };
type NewTask = Pick<
  typeof tasks.$inferInsert,
  'title' | 'assigneeId' | 'startOn' | 'dueOn' | 'description'
>;

/** Creates several tasks at once, in this order. Gives back their ids and audit entries. */
export async function createTasks(
  tx: WorkspaceTx,
  actor: Actor,
  who: Assigner,
  { workspaceId, projectId }: Place,
  newTasks: NewTask[],
) {
  // The same rule as for assigning by hand.
  const names = new Map<string | null, string | null>();
  for (const { assigneeId = null } of newTasks) {
    if (names.has(assigneeId)) continue;
    if (assigneeId !== null && !canChangeAssignee(who, null, assigneeId)) {
      throw new HttpError(403, 'You cannot assign the tasks of this project to others.');
    }
    names.set(assigneeId, await nameOfMember(tx, workspaceId, assigneeId));
  }

  // Take all the numbers at once, and go below what is in the first column already.
  const [project] = await tx
    .update(projects)
    .set({ nextTaskNumber: sql`${projects.nextTaskNumber} + ${newTasks.length}` })
    .where(and(eq(projects.workspaceId, workspaceId), eq(projects.id, projectId)))
    .returning({ next: projects.nextTaskNumber });
  const firstNumber = project!.next - newTasks.length;
  const [last] = await tx
    .select({ position: max(tasks.position) })
    .from(tasks)
    .where(
      and(
        eq(tasks.workspaceId, workspaceId),
        eq(tasks.projectId, projectId),
        eq(tasks.status, 'todo'),
        isNull(tasks.deletedAt),
      ),
    );
  const firstPosition = Math.floor(last?.position ?? 0) + 1;

  const created = await tx
    .insert(tasks)
    .values(
      newTasks.map((task, index) => ({
        ...task,
        workspaceId,
        projectId,
        number: firstNumber + index,
        position: firstPosition + index,
        createdBy: actor.userId,
      })),
    )
    .returning({ id: tasks.id, number: tasks.number });
  const idByNumber = new Map(created.map((task) => [task.number, task.id]));

  return newTasks.map(({ title, startOn = null, dueOn = null, assigneeId = null }, index) => {
    const number = firstNumber + index;
    const id = idByNumber.get(number)!;
    const after = {
      number,
      title,
      status: 'todo',
      startOn,
      dueOn,
      assigneeId,
      assignee: names.get(assigneeId),
    };
    return {
      id,
      entry: { ...aboutTask(actor, workspaceId, { id, projectId }), action: 'task.created' as const, after },
    };
  });
}

/** Creates all tasks of an approved plan, and the links between them. */
export async function createPlannedTasks(
  tx: WorkspaceTx,
  actor: Actor,
  who: Assigner,
  place: Place,
  plan: Plan,
): Promise<NewAuditEntry[]> {
  const keys = new Set(plan.tasks.map((task) => task.key));
  if (keys.size !== plan.tasks.length) throw new HttpError(400, 'Invalid request.');

  const dates = planDates(plan);
  const created = await createTasks(
    tx,
    actor,
    who,
    place,
    plan.tasks.map(({ key, title, assigneeId }) => ({ title, assigneeId, ...dates.get(key)! })),
  );

  // Now the tasks have real ids, so the keys of the plan can be translated.
  const idByKey = new Map(plan.tasks.map((task, index) => [task.key, created[index]!.id]));
  const waitsFor = plan.tasks.map((task) =>
    [...new Set(task.waitsFor)].flatMap((key) => idByKey.get(key) ?? []),
  );
  const links = created.flatMap(({ id }, index) =>
    waitsFor[index]!.map((dependsOnId) => ({
      ...place,
      taskId: id,
      dependsOnId,
      createdBy: actor.userId,
    })),
  );
  if (links.length > 0) await tx.insert(taskDependencies).values(links);

  return created.map(({ entry }, index) => ({
    ...entry,
    after: { ...entry.after, waitsFor: waitsFor[index] },
  }));
}
