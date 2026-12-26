import { and, eq } from 'drizzle-orm';
import { wouldMakeCircle } from '@driftline/shared';
import { writeAudit, type NewAuditEntry } from '../../audit.js';
import { taskDependencies } from '../../db/schema.js';
import { withWorkspace, type WorkspaceTx } from '../../db/withWorkspace.js';
import { HttpError } from '../../errors.js';
import { lockWorkspace, type Actor } from '../access.js';
import { aboutTask, findTask } from './service.js';

/** Says that `taskId` waits for `dependsOnId`. */
export async function addDependency(
  actor: Actor,
  workspaceId: string,
  taskId: string,
  dependsOnId: string,
): Promise<void> {
  await withWorkspace(actor.userId, workspaceId, async (tx) => {
    // Changes in a workspace take turns. Without this, two people adding opposite
    // links at the same moment would each see no circle, and together make one.
    await lockWorkspace(tx, workspaceId);
    const entry = await applyLink(tx, actor, workspaceId, taskId, dependsOnId);
    if (entry) await writeAudit(tx, entry);
  });
}

/** The work of addDependency, for a transaction that has more to do. See applyChange. */
export async function applyLink(
  tx: WorkspaceTx,
  actor: Actor,
  workspaceId: string,
  taskId: string,
  dependsOnId: string,
): Promise<NewAuditEntry | null> {
  const task = await findTask(tx, workspaceId, taskId);
  const other = await findTask(tx, workspaceId, dependsOnId);
  if (other.projectId !== task.projectId) {
    throw new HttpError(400, 'Both tasks must be in the same project.');
  }

  const links = await tx
    .select({ taskId: taskDependencies.taskId, dependsOnId: taskDependencies.dependsOnId })
    .from(taskDependencies)
    .where(
      and(
        eq(taskDependencies.workspaceId, workspaceId),
        eq(taskDependencies.projectId, task.projectId),
      ),
    );
  const isKnown = links.some(
    (link) => link.taskId === taskId && link.dependsOnId === dependsOnId,
  );
  if (isKnown) return null;
  if (wouldMakeCircle(links, { taskId, dependsOnId })) {
    throw new HttpError(
      409,
      `"${other.title}" already waits for this task, so they would wait for each other forever.`,
    );
  }

  await tx.insert(taskDependencies).values({
    workspaceId,
    projectId: task.projectId,
    taskId,
    dependsOnId,
    createdBy: actor.userId,
  });
  return {
    ...aboutTask(actor, workspaceId, task),
    action: 'task.dependency_added',
    after: { dependsOnId, title: other.title },
  };
}

export async function removeDependency(
  actor: Actor,
  workspaceId: string,
  taskId: string,
  dependsOnId: string,
): Promise<void> {
  await withWorkspace(actor.userId, workspaceId, async (tx) => {
    await lockWorkspace(tx, workspaceId);
    const task = await findTask(tx, workspaceId, taskId);
    const other = await findTask(tx, workspaceId, dependsOnId);
    const removed = await tx
      .delete(taskDependencies)
      .where(
        and(
          eq(taskDependencies.workspaceId, workspaceId),
          eq(taskDependencies.taskId, taskId),
          eq(taskDependencies.dependsOnId, dependsOnId),
        ),
      )
      .returning({ taskId: taskDependencies.taskId });
    if (removed.length === 0) throw new HttpError(404, 'This link is already gone.');
    await writeAudit(tx, {
      ...aboutTask(actor, workspaceId, task),
      action: 'task.dependency_removed',
      before: { dependsOnId, title: other.title },
    });
  });
}
