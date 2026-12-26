import { asc, eq } from 'drizzle-orm';
import { AiDownError } from '../../ai/provider.js';
import type { Helper } from '../../ai/read-brief.js';
import { giveCallBack, takeCall } from '../../ai/usage.js';
import { user } from '../../db/auth-schema.js';
import { workspaceMembers } from '../../db/schema.js';
import { withWorkspace, type WorkspaceTx } from '../../db/withWorkspace.js';
import { HttpError } from '../../errors.js';
import { lockWorkspace, type Actor } from '../access.js';

/**
 * Asks the AI because a person pressed a button. `prepare` reads what the question needs,
 * and refuses if something is wrong. Then the question is counted, and asked.
 */
export async function askForPerson<Input, Answer>(
  actor: Actor,
  workspaceId: string,
  prepare: (tx: WorkspaceTx) => Promise<Input>,
  ask: (input: Input, people: Helper[]) => Promise<Answer>,
): Promise<Answer> {
  const { input, people } = await withWorkspace(actor.userId, workspaceId, async (tx) => {
    const { isAiEnabled } = await lockWorkspace(tx, workspaceId);
    const input = await prepare(tx);
    if (!isAiEnabled) {
      throw new HttpError(409, 'The AI is off. The owner can turn it on in the settings.');
    }
    if (!(await takeCall(tx, workspaceId))) {
      throw new HttpError(429, 'The AI has done enough for this workspace today. Try again tomorrow.');
    }
    return { input, people: await findPeople(tx, workspaceId) };
  });

  // No transaction is open while we wait for the AI. See ai/read-chat.ts.
  try {
    return await ask(input, people);
  } catch (error) {
    if (error instanceof AiDownError && !error.isAnswered) {
      await withWorkspace(actor.userId, workspaceId, (tx) => giveCallBack(tx, workspaceId));
    }
    throw error;
  }
}

function findPeople(tx: WorkspaceTx, workspaceId: string): Promise<Helper[]> {
  return tx
    .select({
      userId: workspaceMembers.userId,
      name: user.name,
      jobTitle: workspaceMembers.jobTitle,
    })
    .from(workspaceMembers)
    .innerJoin(user, eq(user.id, workspaceMembers.userId))
    .where(eq(workspaceMembers.workspaceId, workspaceId))
    .orderBy(asc(workspaceMembers.createdAt));
}
