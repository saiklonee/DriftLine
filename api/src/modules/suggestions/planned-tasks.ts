import { and, eq, isNull, max, sql } from 'drizzle-orm';
import { canChangeAssignee, planDates, type Assigner, type Plan } from '@driftline/shared';
import type { NewAuditEntry } from '../../audit.js';
import { projects, taskDependencies, tasks } from '../../db/schema.js';
import type { WorkspaceTx } from '../../db/withWorkspace.js';
import { HttpError } from '../../errors.js';
import { nameOfMember, type Actor } from '../access.js';
import { aboutTask } from '../tasks/service.js';

/** Creates all tasks of an approved plan, and the links between them. */
export async function createPlannedTasks(
  tx: WorkspaceTx,
  actor: Actor,
  who: Assigner,
  { workspaceId, projectId }: { workspaceId: string; projectId: string },
  plan: Plan,
): Promise<NewAuditEntry[]> {
  const keys = new Set(plan.tasks.map((task) => task.key));
  if (keys.size !== plan.tasks.length) throw new HttpError(400, 'Invalid request.');

  // The same rule as for assigning by hand.
  const names = new Map<string | null, string | null>();
  for (const { assigneeId } of plan.tasks) {
    if (names.has(assigneeId)) continue;
    if (assigneeId !== null && !canChangeAssignee(who, null, assigneeId)) {
      throw new HttpError(403, 'You cannot assign the tasks of this project to others.');
    }
    names.set(assigneeId, await nameOfMember(tx, workspaceId, assigneeId));
  }

  // Take all the numbers at once, and go below what is in the first column already.
  const [project] = await tx
    .update(projects)
    .set({ nextTaskNumber: sql`${projects.nextTaskNumber} + ${plan.tasks.length}` })
    .where(and(eq(projects.workspaceId, workspaceId), eq(projects.id, projectId)))
    .returning({ next: projects.nextTaskNumber });
  const firstNumber = project!.next - plan.tasks.length;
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

  const dates = planDates(plan);
  const created = await tx
    .insert(tasks)
    .values(
      plan.tasks.map((task, index) => ({
        workspaceId,
        projectId,
        number: firstNumber + index,
        title: task.title,
        assigneeId: task.assigneeId,
        ...dates.get(task.key)!,
        position: firstPosition + index,
        createdBy: actor.userId,
      })),
    )
    .returning({ id: tasks.id, number: tasks.number });

  // Now the tasks have real ids, so the keys of the plan can be translated.
  const idByNumber = new Map(created.map((task) => [task.number, task.id]));
  const idByKey = new Map(
    plan.tasks.map((task, index) => [task.key, idByNumber.get(firstNumber + index)!]),
  );
  const waitsFor = (key: string) =>
    [...new Set(plan.tasks.find((task) => task.key === key)!.waitsFor)].flatMap(
      (other) => idByKey.get(other) ?? [],
    );
  const links = plan.tasks.flatMap(({ key }) =>
    waitsFor(key).map((dependsOnId) => ({
      workspaceId,
      projectId,
      taskId: idByKey.get(key)!,
      dependsOnId,
      createdBy: actor.userId,
    })),
  );
  if (links.length > 0) await tx.insert(taskDependencies).values(links);

  return plan.tasks.map((task, index) => ({
    ...aboutTask(actor, workspaceId, { id: idByKey.get(task.key)!, projectId }),
    action: 'task.created',
    after: {
      number: firstNumber + index,
      title: task.title,
      status: 'todo',
      ...dates.get(task.key)!,
      assigneeId: task.assigneeId,
      assignee: names.get(task.assigneeId),
      waitsFor: waitsFor(task.key),
    },
  }));
}
