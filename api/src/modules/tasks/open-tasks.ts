import { and, asc, eq, isNull, ne } from 'drizzle-orm';
import { taskDependencies, tasks } from '../../db/schema.js';
import type { WorkspaceTx } from '../../db/withWorkspace.js';

/** All open tasks of the workspace, with what the risk engine needs to know. */
export async function findOpenTasks(tx: WorkspaceTx, workspaceId: string) {
  const rows = await tx
    .select({
      id: tasks.id,
      projectId: tasks.projectId,
      number: tasks.number,
      title: tasks.title,
      status: tasks.status,
      assigneeId: tasks.assigneeId,
      startOn: tasks.startOn,
      dueOn: tasks.dueOn,
      expectedOn: tasks.expectedOn,
    })
    .from(tasks)
    .where(
      and(eq(tasks.workspaceId, workspaceId), isNull(tasks.deletedAt), ne(tasks.status, 'done')),
    )
    .orderBy(asc(tasks.dueOn), asc(tasks.id));
  const links = await tx
    .select({ taskId: taskDependencies.taskId, dependsOnId: taskDependencies.dependsOnId })
    .from(taskDependencies)
    .where(eq(taskDependencies.workspaceId, workspaceId));

  const waitsFor = new Map<string, string[]>();
  for (const { taskId, dependsOnId } of links) {
    const list = waitsFor.get(taskId);
    if (list) list.push(dependsOnId);
    else waitsFor.set(taskId, [dependsOnId]);
  }
  return rows.map((row) => ({ ...row, waitsFor: waitsFor.get(row.id) ?? [] }));
}
