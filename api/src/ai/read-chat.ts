import { setTimeout as wait } from 'node:timers/promises';
import { and, asc, desc, eq, gt, isNull, lte, ne, sql, type SQL } from 'drizzle-orm';
import { writeAudit, type NewAuditEntry } from '../audit.js';
import { user } from '../db/auth-schema.js';
import {
  auditLog,
  messages,
  projects,
  taskDependencies,
  tasks,
  workspaceMembers,
} from '../db/schema.js';
import { withWorkspace, type WorkspaceTx } from '../db/withWorkspace.js';
import { lockWorkspace, type Actor } from '../modules/access.js';
import { findProject } from '../modules/projects/service.js';
import { saveFound } from '../modules/suggestions/create.js';
import { askAboutDelays, checkAnswer, type Answer, type ChatMessage } from './find-delays.js';
import { AiDownError, isAiReady } from './provider.js';
import { giveCallBack, takeCall } from './usage.js';

// Reads the chat of one project after a message was sent, and saves what the AI found as
// suggestions. There is no queue: the chat itself is the list of work. Each project
// remembers up to which change the AI has read, and that number moves in the same
// transaction that saves the suggestions. After a crash it has not moved, so the next
// message, or the next person who opens the project, starts the reading again.

/** People often write one thought in three messages. Tests do not wait. */
const QUIET_MS = Number(process.env.AI_QUIET_MS ?? 10_000);
/** Nobody is still busy with an unread message that is this old: something went wrong. */
export const FORGOTTEN_MS = QUIET_MS * 6;

// A question stays small, because the free plan counts the words per minute.
const MOST_NEW_MESSAGES = 30;
const MOST_CHARACTERS = 10_000;
const OLD_MESSAGES = 6;

/** After sending `messageId`. If someone writes more in the meantime, that one takes over. */
export async function readWhenQuiet(
  actor: Actor,
  workspaceId: string,
  projectId: string,
  messageId: string,
) {
  if (!isAiReady()) return;
  await wait(QUIET_MS);
  const last = await withWorkspace(actor.userId, workspaceId, (tx) =>
    lastMessage(tx, workspaceId, projectId),
  );
  if (last?.id === messageId) await readChat(actor, workspaceId, projectId);
}

/** When someone opens the project. Usually everything is read, and this does nothing. */
export async function readForgotten(actor: Actor, workspaceId: string, projectId: string) {
  const isForgotten = await withWorkspace(actor.userId, workspaceId, async (tx) => {
    const { aiReadTo } = await findProject(tx, workspaceId, projectId);
    const last = await lastMessage(tx, workspaceId, projectId);
    if (!last || last.seq! <= aiReadTo) return false;
    return Date.now() - last.sentAt.getTime() >= FORGOTTEN_MS;
  });
  if (isForgotten) await readChat(actor, workspaceId, projectId);
}

export async function readChat(actor: Actor, workspaceId: string, projectId: string) {
  if (!isAiReady()) return;
  // 1. Read what is new, and count the question.
  const work = await withWorkspace(actor.userId, workspaceId, (tx) =>
    startReading(tx, workspaceId, projectId),
  );
  if (!work) return;

  // 2. Ask. No transaction is open here, so nobody has to wait for the AI.
  let answer: Answer;
  try {
    answer = await askAboutDelays(work);
  } catch (error) {
    if (error instanceof AiDownError && !error.isAnswered) {
      await withWorkspace(actor.userId, workspaceId, (tx) => giveCallBack(tx, workspaceId));
    }
    throw error;
  }

  // 3. Save the suggestions, and that these messages are read.
  await withWorkspace(actor.userId, workspaceId, (tx) =>
    finishReading(tx, actor, workspaceId, projectId, work, answer),
  );
}

/** Null when there is nothing to do: the AI is off, all is read, or the limit is reached. */
async function startReading(tx: WorkspaceTx, workspaceId: string, projectId: string) {
  const workspace = await lockWorkspace(tx, workspaceId);
  if (!workspace.isAiEnabled) return null;
  const { aiReadTo } = await findProject(tx, workspaceId, projectId);

  const unread = await sentMessages(
    tx,
    workspaceId,
    projectId,
    gt(auditLog.seq, aiReadTo),
    asc(auditLog.seq),
    MOST_NEW_MESSAGES,
  );
  if (unread.length === 0) return null;
  if (!(await takeCall(tx, workspaceId))) return null;

  let characters = 0;
  // Always at least one, however long it is. The rest is read the next time.
  const batch = unread.filter(({ body }, index) => {
    characters += body.length;
    return index === 0 || characters <= MOST_CHARACTERS;
  });
  const older = await sentMessages(
    tx,
    workspaceId,
    projectId,
    and(
      lte(auditLog.seq, aiReadTo),
      gt(auditLog.seq, await turnedOnAt(tx, workspaceId)),
      isNull(messages.deletedAt),
    ),
    desc(auditLog.seq),
    OLD_MESSAGES,
  );

  return {
    readFrom: aiReadTo,
    readTo: batch.at(-1)!.seq!,
    oldMessages: older.reverse().map(toChatMessage),
    newMessages: batch.filter((message) => !message.deletedAt).map(toChatMessage),
    names: await namesOf(tx, workspaceId),
    ...(await openTasks(tx, workspaceId, projectId)),
  };
}

/** When the owner turned the AI on, as a number in the audit log. Nobody knew before that
    an AI would read the chat, so older messages are never sent, not even to compare. */
async function turnedOnAt(tx: WorkspaceTx, workspaceId: string) {
  const [last] = await tx
    .select({ seq: auditLog.seq })
    .from(auditLog)
    .where(and(eq(auditLog.workspaceId, workspaceId), eq(auditLog.action, 'workspace.ai_changed')))
    .orderBy(desc(auditLog.seq))
    .limit(1);
  return last?.seq ?? 0;
}

type Work = NonNullable<Awaited<ReturnType<typeof startReading>>>;

async function finishReading(
  tx: WorkspaceTx,
  actor: Actor,
  workspaceId: string,
  projectId: string,
  work: Work,
  answer: Answer,
) {
  const workspace = await lockWorkspace(tx, workspaceId);
  const { aiReadTo } = await findProject(tx, workspaceId, projectId);
  // Someone else has read them in the meantime, or the owner turned the AI off.
  if (aiReadTo !== work.readFrom || !workspace.isAiEnabled) return;

  // Seconds have passed. So the answer is checked with the tasks as they are now.
  const chat = { ...work, ...(await openTasks(tx, workspaceId, projectId)) };
  const found = checkAnswer(answer, chat, new Date().toISOString().slice(0, 10));
  const entries: NewAuditEntry[] = [];
  for (const item of found) {
    const [message] = await tx
      .select({ authorId: messages.authorId })
      .from(messages)
      .where(
        and(
          eq(messages.workspaceId, workspaceId),
          eq(messages.id, item.messageId),
          isNull(messages.deletedAt),
        ),
      );
    if (!message) continue;
    const place = { workspaceId, projectId };
    entries.push(...(await saveFound(tx, actor, place, item, message.authorId)));
  }
  await tx
    .update(projects)
    .set({ aiReadTo: work.readTo })
    .where(and(eq(projects.workspaceId, workspaceId), eq(projects.id, projectId)));
  const [first, ...rest] = entries;
  if (first) await writeAudit(tx, first, ...rest);
}

/** Messages of a project, with the numbers that their sending has in the audit log. */
async function sentMessages(
  tx: WorkspaceTx,
  workspaceId: string,
  projectId: string,
  which: SQL | undefined,
  order: SQL,
  limit: number,
) {
  return tx
    .select({
      id: messages.id,
      seq: auditLog.seq,
      authorId: messages.authorId,
      authorName: user.name,
      body: messages.body,
      sentAt: messages.createdAt,
      deletedAt: messages.deletedAt,
    })
    .from(auditLog)
    .innerJoin(
      messages,
      and(
        eq(messages.workspaceId, auditLog.workspaceId),
        // entity_id is text, because people have text ids and messages have uuids.
        eq(messages.id, sql`${auditLog.entityId}::uuid`),
      ),
    )
    .innerJoin(user, eq(user.id, messages.authorId))
    .where(
      and(
        eq(auditLog.workspaceId, workspaceId),
        eq(auditLog.projectId, projectId),
        eq(auditLog.action, 'message.sent'),
        which,
      ),
    )
    .orderBy(order)
    .limit(limit);
}

async function lastMessage(tx: WorkspaceTx, workspaceId: string, projectId: string) {
  const newest = desc(auditLog.seq);
  const [last] = await sentMessages(tx, workspaceId, projectId, undefined, newest, 1);
  return last;
}

type SentMessage = Awaited<ReturnType<typeof sentMessages>>[number];

function toChatMessage({ id, authorId, authorName, body, sentAt }: SentMessage): ChatMessage {
  return { id, authorId, authorName, body, day: sentAt.toISOString().slice(0, 10) };
}

/** The open tasks of one project, and what waits for what. */
async function openTasks(tx: WorkspaceTx, workspaceId: string, projectId: string) {
  const open = await tx
    .select({
      id: tasks.id,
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
        eq(tasks.projectId, projectId),
        isNull(tasks.deletedAt),
        ne(tasks.status, 'done'),
      ),
    )
    .orderBy(asc(tasks.number));
  const links = await tx
    .select({ taskId: taskDependencies.taskId, dependsOnId: taskDependencies.dependsOnId })
    .from(taskDependencies)
    .where(
      and(
        eq(taskDependencies.workspaceId, workspaceId),
        eq(taskDependencies.projectId, projectId),
      ),
    );
  return { tasks: open, links };
}

async function namesOf(tx: WorkspaceTx, workspaceId: string) {
  const members = await tx
    .select({ userId: workspaceMembers.userId, name: user.name })
    .from(workspaceMembers)
    .innerJoin(user, eq(user.id, workspaceMembers.userId))
    .where(eq(workspaceMembers.workspaceId, workspaceId));
  return new Map(members.map(({ userId, name }) => [userId, name]));
}
