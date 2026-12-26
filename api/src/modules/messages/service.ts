import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import {
  can,
  findMentioned,
  type Mention,
  type MessagePage,
  type NewMessage,
} from '@driftline/shared';
import { writeAudit } from '../../audit.js';
import { user } from '../../db/auth-schema.js';
import { messageMentions, messages, projects, workspaceMembers } from '../../db/schema.js';
import { withWorkspace, type WorkspaceTx } from '../../db/withWorkspace.js';
import { HttpError } from '../../errors.js';
import { lockWorkspace, notAllowed, type Actor } from '../access.js';
import { findProject } from '../projects/service.js';
import { withdrawFromMessage } from '../suggestions/create.js';

const PAGE_SIZE = 40;
const MOST_MENTIONS = 20;

/** One page of the chat, newest first. `before` is the oldest message you have. */
export async function listMessages(
  userId: string,
  workspaceId: string,
  projectId: string,
  before?: string,
): Promise<MessagePage> {
  return withWorkspace(userId, workspaceId, async (tx) => {
    await findProject(tx, workspaceId, projectId);
    // The same way of paging as in the audit log: continue after a known message.
    const olderThanCursor = before
      ? sql`(${messages.createdAt}, ${messages.id}) < (
          SELECT created_at, id FROM messages WHERE id = ${before} AND workspace_id = ${workspaceId}
        )`
      : undefined;
    const rows = await tx
      .select({
        id: messages.id,
        authorId: messages.authorId,
        authorName: user.name,
        body: messages.body,
        createdAt: messages.createdAt,
      })
      .from(messages)
      .innerJoin(user, eq(user.id, messages.authorId))
      .where(
        and(
          eq(messages.workspaceId, workspaceId),
          eq(messages.projectId, projectId),
          isNull(messages.deletedAt),
          olderThanCursor,
        ),
      )
      .orderBy(desc(messages.createdAt), desc(messages.id))
      .limit(PAGE_SIZE + 1); // one extra, to know whether there is a next page

    const page = rows.slice(0, PAGE_SIZE);
    const mentions = await tx
      .select({
        messageId: messageMentions.messageId,
        userId: messageMentions.userId,
        name: messageMentions.name,
      })
      .from(messageMentions)
      .where(
        and(
          eq(messageMentions.workspaceId, workspaceId),
          inArray(
            messageMentions.messageId,
            page.map((message) => message.id),
          ),
        ),
      );
    return {
      messages: page.map((message) => ({
        ...message,
        mentions: mentions
          .filter((mention) => mention.messageId === message.id)
          .map(({ userId, name }) => ({ userId, name })),
      })),
      nextCursor: rows.length > PAGE_SIZE ? page.at(-1)!.id : null,
    };
  });
}

/** The last messages in any project that mention you, newest first. */
export async function listMentions(userId: string, workspaceId: string): Promise<Mention[]> {
  return withWorkspace(userId, workspaceId, (tx) =>
    tx
      .select({
        id: messages.id,
        projectId: messages.projectId,
        authorId: messages.authorId,
        authorName: user.name,
        body: messages.body,
        createdAt: messages.createdAt,
      })
      .from(messageMentions)
      .innerJoin(
        messages,
        and(
          eq(messages.workspaceId, messageMentions.workspaceId),
          eq(messages.id, messageMentions.messageId),
        ),
      )
      .innerJoin(
        projects,
        and(eq(projects.workspaceId, messages.workspaceId), eq(projects.id, messages.projectId)),
      )
      .innerJoin(user, eq(user.id, messages.authorId))
      .where(
        and(
          eq(messageMentions.workspaceId, workspaceId),
          eq(messageMentions.userId, userId),
          isNull(messages.deletedAt),
          isNull(projects.deletedAt),
        ),
      )
      .orderBy(desc(messages.createdAt), desc(messages.id))
      .limit(MOST_MENTIONS),
  );
}

/**
 * Sending the same message again, after a lost answer, changes nothing. The result says
 * whether there is something new for the AI to read.
 */
export async function sendMessage(
  actor: Actor,
  workspaceId: string,
  projectId: string,
  { id, body }: NewMessage,
): Promise<boolean> {
  return withWorkspace(actor.userId, workspaceId, async (tx) => {
    const { isAiEnabled } = await lockWorkspace(tx, workspaceId);
    await findProject(tx, workspaceId, projectId);
    const inserted = await tx
      .insert(messages)
      .values({
        id,
        workspaceId,
        projectId,
        authorId: actor.userId,
        body,
        // now() is when we started, which may be before we waited for our turn. This
        // is the real time, so a message can never appear above one that was there.
        createdAt: sql`clock_timestamp()`,
      })
      .onConflictDoNothing()
      .returning({ id: messages.id });
    if (inserted.length === 0) return false;
    await saveMentions(tx, actor, workspaceId, id, body);

    await writeAudit(tx, {
      workspaceId,
      projectId,
      actorUserId: actor.userId,
      requestId: actor.requestId,
      action: 'message.sent',
      entityType: 'message',
      entityId: id,
      // Without the text. A message never changes, so its own row still has it.
    });
    return isAiEnabled;
  });
}

/** The API finds the names itself, so a browser cannot claim that someone was mentioned. */
async function saveMentions(
  tx: WorkspaceTx,
  actor: Actor,
  workspaceId: string,
  messageId: string,
  body: string,
) {
  if (!body.includes('@')) return;
  const members = await tx
    .select({ userId: workspaceMembers.userId, name: user.name })
    .from(workspaceMembers)
    .innerJoin(user, eq(user.id, workspaceMembers.userId))
    .where(eq(workspaceMembers.workspaceId, workspaceId));
  const mentioned = findMentioned(body, members).filter(({ userId }) => userId !== actor.userId);
  if (mentioned.length === 0) return;
  await tx
    .insert(messageMentions)
    .values(mentioned.map(({ userId, name }) => ({ workspaceId, messageId, userId, name })));
}

/** Hides it, but keeps the row. */
export async function deleteMessage(
  actor: Actor,
  workspaceId: string,
  messageId: string,
): Promise<void> {
  await withWorkspace(actor.userId, workspaceId, async (tx, access) => {
    await lockWorkspace(tx, workspaceId);
    const isMessage = and(eq(messages.workspaceId, workspaceId), eq(messages.id, messageId));
    const [message] = await tx
      .select({ authorId: messages.authorId, projectId: messages.projectId })
      .from(messages)
      .where(and(isMessage, isNull(messages.deletedAt)));
    if (!message) throw new HttpError(404, 'Message not found.');
    await findProject(tx, workspaceId, message.projectId);
    const isMine = message.authorId === actor.userId;
    if (!isMine && !can(access, 'discussion.moderate')) throw notAllowed();

    const deletedAt = new Date();
    await tx.update(messages).set({ deletedAt }).where(isMessage);
    await writeAudit(
      tx,
      {
        workspaceId,
        projectId: message.projectId,
        actorUserId: actor.userId,
        requestId: actor.requestId,
        action: 'message.deleted',
        entityType: 'message',
        entityId: messageId,
        before: { authorId: message.authorId, deletedAt: null },
        after: { authorId: message.authorId, deletedAt },
      },
      ...(await withdrawFromMessage(tx, actor, workspaceId, messageId)),
    );
  });
}
