import { and, eq, inArray, isNull } from 'drizzle-orm';
import type { GithubSetting, PullRequest } from '@driftline/shared';
import { writeAudit, type NewAuditEntry } from '../../audit.js';
import { user } from '../../db/auth-schema.js';
import {
  githubConnections,
  taskPullRequests,
  tasks,
  workspaceMembers,
} from '../../db/schema.js';
import { withWorkspace, type WorkspaceTx } from '../../db/withWorkspace.js';
import { HttpError } from '../../errors.js';
import { lockWorkspace, requirePermission, type Actor } from '../access.js';
import { findProject } from '../projects/service.js';
import { saveDone } from '../suggestions/create.js';
import { aboutTask, findTask } from '../tasks/service.js';
import type { News, PullRequestNews } from './news.js';
import { secretOf } from './signature.js';

type Connection = typeof githubConnections.$inferSelect;

/** Only for people who may change it, because it contains the secret. */
export async function readConnection(
  userId: string,
  workspaceId: string,
  projectId: string,
): Promise<GithubSetting> {
  return withWorkspace(userId, workspaceId, async (tx, access) => {
    requirePermission(access, 'projects.manage');
    await findProject(tx, workspaceId, projectId);
    const [found] = await tx
      .select({
        id: githubConnections.id,
        repository: githubConnections.repository,
        connectedBy: user.name,
        memberId: workspaceMembers.userId,
      })
      .from(githubConnections)
      .innerJoin(user, eq(user.id, githubConnections.createdBy))
      .leftJoin(
        workspaceMembers,
        and(
          eq(workspaceMembers.workspaceId, workspaceId),
          eq(workspaceMembers.userId, githubConnections.createdBy),
        ),
      )
      .where(isOfProject(workspaceId, projectId));
    if (!found) return { connection: null };
    return {
      connection: {
        address: `${process.env.BETTER_AUTH_URL}/api/hooks/github/${found.id}`,
        secret: secretOf(found.id),
        repository: found.repository,
        connectedBy: found.connectedBy,
        isWorking: found.memberId !== null,
      },
    };
  });
}

export async function connectProject(actor: Actor, workspaceId: string, projectId: string) {
  await withWorkspace(actor.userId, workspaceId, async (tx, access) => {
    requirePermission(access, 'projects.manage');
    await lockWorkspace(tx, workspaceId);
    await findProject(tx, workspaceId, projectId);
    const [connection] = await tx
      .insert(githubConnections)
      .values({ workspaceId, projectId, createdBy: actor.userId })
      .onConflictDoNothing()
      .returning();
    if (!connection) throw new HttpError(409, 'This project is connected already.');
    await writeAudit(tx, { ...aboutConnection(actor, connection), action: 'github.connected' });
  });
}

/** From now on GitHub's calls are refused. Links that exist stay at their tasks. */
export async function disconnectProject(actor: Actor, workspaceId: string, projectId: string) {
  await withWorkspace(actor.userId, workspaceId, async (tx, access) => {
    requirePermission(access, 'projects.manage');
    await lockWorkspace(tx, workspaceId);
    await findProject(tx, workspaceId, projectId);
    const [connection] = await tx
      .delete(githubConnections)
      .where(isOfProject(workspaceId, projectId))
      .returning();
    if (!connection) throw new HttpError(404, 'This project is not connected.');
    await writeAudit(tx, {
      ...aboutConnection(actor, connection),
      action: 'github.disconnected',
      before: { repository: connection.repository },
    });
  });
}

/** What GitHub told us. The signature is checked already. */
export async function receiveNews(connection: Connection, requestId: string, news: News) {
  const { workspaceId, projectId } = connection;
  const actor = { userId: connection.createdBy, requestId };
  await withWorkspace(actor.userId, workspaceId, async (tx) => {
    await lockWorkspace(tx, workspaceId);
    await findProject(tx, workspaceId, projectId);

    const entries: NewAuditEntry[] = [];
    const { repository } = news;
    const [confirmed] = await tx
      .update(githubConnections)
      .set({ repository, confirmedAt: new Date() })
      .where(and(isOfProject(workspaceId, projectId), isNull(githubConnections.repository)))
      .returning();
    if (confirmed) {
      const about = aboutConnection(actor, confirmed);
      entries.push({ ...about, action: 'github.confirmed', after: { repository } });
    }
    if (news.pullRequest) {
      entries.push(...(await savePullRequest(tx, actor, connection, news.pullRequest)));
    }
    const [first, ...rest] = entries;
    if (first) await writeAudit(tx, first, ...rest);
  });
}

/** Links the pull request to the tasks that it mentions now, and to no others. */
async function savePullRequest(
  tx: WorkspaceTx,
  actor: Actor,
  { workspaceId, projectId }: Connection,
  { changedAt, taskNumbers, ...pullRequest }: PullRequestNews,
): Promise<NewAuditEntry[]> {
  const { repository, number, title, url, state, author } = pullRequest;
  const isThisOne = and(
    eq(taskPullRequests.workspaceId, workspaceId),
    eq(taskPullRequests.projectId, projectId),
    eq(taskPullRequests.repository, repository),
    eq(taskPullRequests.number, number),
  );
  const links = await tx.select().from(taskPullRequests).where(isThisOne);
  // GitHub does not promise an order. We know something newer already.
  if (links.some((link) => link.changedAt > changedAt)) return [];

  const mentioned = await tx
    .select({ id: tasks.id, projectId: tasks.projectId, status: tasks.status })
    .from(tasks)
    .where(
      and(
        eq(tasks.workspaceId, workspaceId),
        eq(tasks.projectId, projectId),
        inArray(tasks.number, taskNumbers),
        isNull(tasks.deletedAt),
      ),
    );

  const entries: NewAuditEntry[] = [];
  for (const task of mentioned) {
    const known = links.find((link) => link.taskId === task.id);
    // The same news again, or a change that we do not show, such as a new commit.
    const isSame = known && known.title === title && known.state === state && known.url === url;
    await tx
      .insert(taskPullRequests)
      .values({ workspaceId, projectId, taskId: task.id, ...pullRequest, changedAt })
      .onConflictDoUpdate({
        target: [
          taskPullRequests.workspaceId,
          taskPullRequests.taskId,
          taskPullRequests.repository,
          taskPullRequests.number,
        ],
        set: { title, url, state, author, changedAt },
      });
    if (isSame) continue;
    entries.push({
      ...aboutTask(actor, workspaceId, task),
      action: 'pull_request.changed',
      before: known ? { state: known.state } : null,
      after: { repository, number, title, state },
    });
    const isJustMerged = state === 'merged' && known?.state !== 'merged';
    if (isJustMerged && task.status !== 'done' && !(await hasOpenOne(tx, workspaceId, task.id))) {
      const place = { workspaceId, projectId };
      const { entries: suggested } = await saveDone(tx, actor, place, task.id, pullRequest);
      entries.push(...suggested);
    }
  }

  // Someone took "T-12" out of the title. This is no pull request of task 12 any more.
  const mentionedIds = new Set(mentioned.map((task) => task.id));
  for (const { taskId } of links.filter((link) => !mentionedIds.has(link.taskId))) {
    await tx.delete(taskPullRequests).where(and(isThisOne, eq(taskPullRequests.taskId, taskId)));
    entries.push({
      ...aboutTask(actor, workspaceId, { id: taskId, projectId }),
      action: 'pull_request.unlinked',
      before: { repository, number, title },
    });
  }
  return entries;
}

/** Part of the work is still in another pull request. */
async function hasOpenOne(tx: WorkspaceTx, workspaceId: string, taskId: string) {
  const [open] = await tx
    .select({ number: taskPullRequests.number })
    .from(taskPullRequests)
    .where(
      and(
        eq(taskPullRequests.workspaceId, workspaceId),
        eq(taskPullRequests.taskId, taskId),
        inArray(taskPullRequests.state, ['open', 'draft']),
      ),
    )
    .limit(1);
  return open !== undefined;
}

export async function listPullRequests(
  userId: string,
  workspaceId: string,
  taskId: string,
): Promise<PullRequest[]> {
  return withWorkspace(userId, workspaceId, async (tx) => {
    await findTask(tx, workspaceId, taskId);
    return tx
      .select({
        repository: taskPullRequests.repository,
        number: taskPullRequests.number,
        title: taskPullRequests.title,
        url: taskPullRequests.url,
        state: taskPullRequests.state,
        author: taskPullRequests.author,
      })
      .from(taskPullRequests)
      .where(
        and(eq(taskPullRequests.workspaceId, workspaceId), eq(taskPullRequests.taskId, taskId)),
      )
      .orderBy(taskPullRequests.repository, taskPullRequests.number);
  });
}

function isOfProject(workspaceId: string, projectId: string) {
  return and(
    eq(githubConnections.workspaceId, workspaceId),
    eq(githubConnections.projectId, projectId),
  );
}

function aboutConnection(actor: Actor, { id, workspaceId, projectId }: Connection) {
  return {
    workspaceId,
    projectId,
    actorUserId: actor.userId,
    requestId: actor.requestId,
    entityType: 'github',
    entityId: id,
  };
}
