import { waitUntil } from '@vercel/functions';
import { and, eq, isNull } from 'drizzle-orm';
import { searchItems } from '../db/schema.js';
import { withWorkspace } from '../db/withWorkspace.js';
import { lockWorkspace } from '../modules/access.js';
import { embed, isMeaningOn } from './embed.js';

// The triggers in Postgres put every new text into the search, without its embedding. This
// adds the embeddings afterwards. The rows without one are the list of work, so nothing is
// lost when the server stops: the next change or the next search goes on with them.

const BATCH = 16;
/** So that one request cannot keep a server busy for minutes. */
const MOST_BATCHES = 40;

type Log = { error: (error: unknown) => void };

/** The workspaces that are being filled now, and whether something new came since then. */
const busy = new Map<string, { hasNews: boolean }>();

/** Call this after a change. Nobody waits for it: the answer goes out now. */
export function fillSearchLater(userId: string, workspaceId: string, log: Log) {
  if (!isMeaningOn()) return;
  const running = busy.get(workspaceId);
  if (running) {
    // When 50 people write at once, 50 fillers would all calculate the same embeddings.
    running.hasNews = true;
    return;
  }
  waitUntil(fillUntilDone(userId, workspaceId).catch((error: unknown) => log.error(error)));
}

async function fillUntilDone(userId: string, workspaceId: string) {
  const mine = { hasNews: true };
  busy.set(workspaceId, mine);
  try {
    while (mine.hasNews) {
      mine.hasNews = false;
      await fillSearch(userId, workspaceId);
    }
  } finally {
    busy.delete(workspaceId);
  }
}

export async function fillSearch(userId: string, workspaceId: string) {
  for (let count = 0; count < MOST_BATCHES; count += 1) {
    const items = await withWorkspace(userId, workspaceId, (tx) =>
      tx
        .select()
        .from(searchItems)
        .where(and(eq(searchItems.workspaceId, workspaceId), isNull(searchItems.embedding)))
        .limit(BATCH),
    );
    if (items.length === 0) return;

    // No transaction is open here, so nobody has to wait for the model.
    const done: { item: (typeof items)[number]; embedding: number[] }[] = [];
    for (const item of items) done.push({ item, embedding: await embed(item.text) });

    // No audit row: this repeats what stands elsewhere, and nobody changed anything.
    await withWorkspace(userId, workspaceId, async (tx) => {
      await lockWorkspace(tx, workspaceId);
      for (const { item, embedding } of done) {
        await tx
          .update(searchItems)
          .set({ embedding })
          .where(
            and(
              eq(searchItems.workspaceId, workspaceId),
              eq(searchItems.kind, item.kind),
              eq(searchItems.itemId, item.itemId),
              eq(searchItems.part, item.part),
              // Someone may have changed the text in the meantime. Then it is still to do.
              eq(searchItems.text, item.text),
            ),
          );
      }
    });
  }
}
