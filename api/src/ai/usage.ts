import { and, eq, lt, sql } from 'drizzle-orm';
import { aiUsage } from '../db/schema.js';
import type { WorkspaceTx } from '../db/withWorkspace.js';

/** All workspaces share one free plan, so one busy team must not use up everything. */
export const MOST_CALLS_PER_DAY = 20;

const today = () => new Date().toISOString().slice(0, 10);

/**
 * Counts one question to the AI, before it is asked. False when the limit of the day is
 * reached. Counting and checking is one statement, so two at once cannot both be the 20th.
 */
export async function takeCall(tx: WorkspaceTx, workspaceId: string): Promise<boolean> {
  const taken = await tx
    .insert(aiUsage)
    .values({ workspaceId, day: today(), calls: 1 })
    .onConflictDoUpdate({
      target: [aiUsage.workspaceId, aiUsage.day],
      set: { calls: sql`${aiUsage.calls} + 1` },
      setWhere: lt(aiUsage.calls, MOST_CALLS_PER_DAY),
    })
    .returning({ calls: aiUsage.calls });
  return taken.length > 0;
}

/** The AI did not answer, so that question does not count. An answer that we cannot use does
    count: else one strange message could use up the free plan, again and again. */
export async function giveCallBack(tx: WorkspaceTx, workspaceId: string) {
  await tx
    .update(aiUsage)
    .set({ calls: sql`${aiUsage.calls} - 1` })
    .where(and(eq(aiUsage.workspaceId, workspaceId), eq(aiUsage.day, today())));
}
