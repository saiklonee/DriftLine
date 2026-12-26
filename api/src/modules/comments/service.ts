import { and, asc, eq, isNull } from 'drizzle-orm';
import { can, type Comment } from '@driftline/shared';
import { writeAudit } from '../../audit.js';
import { user } from '../../db/auth-schema.js';
import { comments } from '../../db/schema.js';
import { withWorkspace, type WorkspaceTx } from '../../db/withWorkspace.js';
import { HttpError } from '../../errors.js';
import { lockWorkspace, notAllowed, type Actor } from '../access.js';
import { aboutTask, findTask } from '../tasks/service.js';

// In the audit log these changes belong to the task, so its history has everything.

export async function listComments(
  userId: string,
  workspaceId: string,
  taskId: string,
): Promise<Comment[]> {
  return withWorkspace(userId, workspaceId, async (tx) => {
    await findTask(tx, workspaceId, taskId);
    return tx
      .select({
        id: comments.id,
        authorId: comments.authorId,
        authorName: user.name,
        body: comments.body,
        createdAt: comments.createdAt,
        editedAt: comments.editedAt,
      })
      .from(comments)
      .innerJoin(user, eq(user.id, comments.authorId))
      .where(
        and(
          eq(comments.workspaceId, workspaceId),
          eq(comments.taskId, taskId),
          isNull(comments.deletedAt),
        ),
      )
      .orderBy(asc(comments.createdAt), asc(comments.id));
  });
}

export async function addComment(
  actor: Actor,
  workspaceId: string,
  taskId: string,
  body: string,
): Promise<void> {
  await withWorkspace(actor.userId, workspaceId, async (tx) => {
    await lockWorkspace(tx, workspaceId);
    const task = await findTask(tx, workspaceId, taskId);
    const [comment] = await tx
      .insert(comments)
      .values({ workspaceId, taskId, authorId: actor.userId, body })
      .returning({ id: comments.id });
    await writeAudit(tx, {
      ...aboutTask(actor, workspaceId, task),
      action: 'comment.created',
      after: { commentId: comment!.id, body },
    });
  });
}

/** Only the author can change the words, not even an owner. */
export async function editComment(
  actor: Actor,
  workspaceId: string,
  commentId: string,
  body: string,
): Promise<void> {
  await withWorkspace(actor.userId, workspaceId, async (tx) => {
    await lockWorkspace(tx, workspaceId);
    const { comment, task } = await findComment(tx, workspaceId, commentId);
    if (comment.authorId !== actor.userId) throw notAllowed();
    if (comment.body === body) return;

    await tx
      .update(comments)
      .set({ body, editedAt: new Date() })
      .where(isComment(workspaceId, commentId));
    await writeAudit(tx, {
      ...aboutTask(actor, workspaceId, task),
      action: 'comment.edited',
      before: { commentId, body: comment.body },
      after: { commentId, body },
    });
  });
}

/** Hides it, but keeps the row. */
export async function deleteComment(
  actor: Actor,
  workspaceId: string,
  commentId: string,
): Promise<void> {
  await withWorkspace(actor.userId, workspaceId, async (tx, access) => {
    await lockWorkspace(tx, workspaceId);
    const { comment, task } = await findComment(tx, workspaceId, commentId);
    const isMine = comment.authorId === actor.userId;
    if (!isMine && !can(access, 'discussion.moderate')) throw notAllowed();

    const deletedAt = new Date();
    await tx.update(comments).set({ deletedAt }).where(isComment(workspaceId, commentId));
    await writeAudit(tx, {
      ...aboutTask(actor, workspaceId, task),
      action: 'comment.deleted',
      before: { commentId, authorId: comment.authorId, deletedAt: null },
      after: { commentId, authorId: comment.authorId, deletedAt },
    });
  });
}

async function findComment(tx: WorkspaceTx, workspaceId: string, commentId: string) {
  const [comment] = await tx
    .select()
    .from(comments)
    .where(and(isComment(workspaceId, commentId), isNull(comments.deletedAt)));
  if (!comment) throw new HttpError(404, 'Comment not found.');
  return { comment, task: await findTask(tx, workspaceId, comment.taskId) };
}

function isComment(workspaceId: string, commentId: string) {
  return and(eq(comments.workspaceId, workspaceId), eq(comments.id, commentId));
}
