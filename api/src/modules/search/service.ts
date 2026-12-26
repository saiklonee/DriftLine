import { and, asc, eq, gt, isNotNull, isNull, ne, sql } from 'drizzle-orm';
import type { Found, FoundList, SimilarTask } from '@driftline/shared';
import { user } from '../../db/auth-schema.js';
import {
  comments,
  decisions,
  documents,
  messages,
  projects,
  searchItems,
  tasks,
} from '../../db/schema.js';
import { withWorkspace, type WorkspaceTx } from '../../db/withWorkspace.js';
import { embed, isMeaningOn } from '../../search/embed.js';
import { findProject } from '../projects/service.js';
import { mergeByPlace, type Piece } from './merge.js';
import { haveSameNumbers, LEAST_SIMILAR_TITLE } from './same-task.js';

const MOST_RESULTS = 12;
/** How many pieces each of the two ways gives to the common list. */
const MOST_PIECES = 40;

/** Less similar than this is not about the same thing. */
const LEAST_SIMILAR = 0.3;

type Log = { error: (error: unknown) => void };

/** Finds texts by their words and by their meaning, in everything the workspace wrote. */
export async function search(
  userId: string,
  workspaceId: string,
  text: string,
  log: Log,
): Promise<FoundList> {
  // Before the transaction, so that no connection waits for the model.
  const meaning = await meaningOf(text, log);
  return withWorkspace(userId, workspaceId, async (tx) => {
    const byWords = await findByWords(tx, workspaceId, text);
    const byMeaning = meaning ? await findByMeaning(tx, workspaceId, meaning) : [];
    const best = mergeByPlace(byWords, byMeaning).slice(0, MOST_RESULTS);
    const results: Found[] = [];
    for (const piece of best) {
      const found = await describe(tx, workspaceId, piece);
      if (found) results.push({ ...found, text: excerpt(piece.text, text) });
    }
    return { results, byMeaning: meaning !== null };
  });
}

/** Null when the model is off or broken. The search by words still works then. */
async function meaningOf(text: string, log: Log): Promise<number[] | null> {
  if (!isMeaningOn()) return null;
  try {
    return await embed(text);
  } catch (error) {
    log.error(error);
    return null;
  }
}

const pieceFields = {
  kind: searchItems.kind,
  itemId: searchItems.itemId,
  text: searchItems.text,
};
const ofLivingProject = and(
  eq(projects.workspaceId, searchItems.workspaceId),
  eq(projects.id, searchItems.projectId),
  isNull(projects.deletedAt),
);

async function findByWords(tx: WorkspaceTx, workspaceId: string, text: string): Promise<Piece[]> {
  // Understands "quotes" and -minus, and never fails, whatever people type.
  const query = sql`websearch_to_tsquery('english', ${text})`;
  // Also a part of a word or a code, such as "INV-20". % and _ must mean themselves.
  const pattern = `%${text.replace(/[\\%_]/g, '\\$&')}%`;
  return tx
    .select(pieceFields)
    .from(searchItems)
    .innerJoin(projects, ofLivingProject)
    .where(
      and(
        eq(searchItems.workspaceId, workspaceId),
        sql`(${searchItems.words} @@ ${query} OR ${searchItems.text} ILIKE ${pattern})`,
      ),
    )
    .orderBy(sql`ts_rank(${searchItems.words}, ${query}) DESC`, searchItems.itemId)
    .limit(MOST_PIECES);
}

/** How similar a piece is to these numbers. 1 is the same, 0 has nothing to do with it. */
function similarityTo(meaning: number[]) {
  // <=> is the distance that pgvector calculates: 0 for the same direction.
  return sql<number>`1 - (${searchItems.embedding} <=> ${JSON.stringify(meaning)}::vector)`;
}

async function findByMeaning(
  tx: WorkspaceTx,
  workspaceId: string,
  meaning: number[],
): Promise<Piece[]> {
  const similarity = similarityTo(meaning);
  const nearest = tx
    .select({ ...pieceFields, similarity: similarity.as('similarity') })
    .from(searchItems)
    .innerJoin(projects, ofLivingProject)
    .where(and(eq(searchItems.workspaceId, workspaceId), isNotNull(searchItems.embedding)))
    .orderBy(sql`similarity DESC`)
    .limit(MOST_PIECES)
    .as('nearest');
  return tx
    .select({ kind: nearest.kind, itemId: nearest.itemId, text: nearest.text })
    .from(nearest)
    .where(gt(nearest.similarity, LEAST_SIMILAR))
    .orderBy(sql`similarity DESC`);
}

/** Loads what a link to the source needs. Null if it is gone in the meantime. */
async function describe(
  tx: WorkspaceTx,
  workspaceId: string,
  { kind, itemId }: Piece,
): Promise<Omit<Found, 'text'> | null> {
  const project = { projectName: projects.name, projectSlug: projects.slug };
  const found = { kind, id: itemId, taskNumber: null, documentId: null };
  switch (kind) {
    case 'task': {
      const [row] = await tx
        .select({ ...project, title: tasks.title, taskNumber: tasks.number })
        .from(tasks)
        .innerJoin(projects, inProject(tasks))
        .where(and(eq(tasks.workspaceId, workspaceId), eq(tasks.id, itemId)));
      return row ? { ...found, ...row } : null;
    }
    case 'comment': {
      const [row] = await tx
        .select({ ...project, title: tasks.title, taskNumber: tasks.number })
        .from(comments)
        .innerJoin(
          tasks,
          and(eq(tasks.workspaceId, comments.workspaceId), eq(tasks.id, comments.taskId)),
        )
        .innerJoin(projects, inProject(tasks))
        .where(and(eq(comments.workspaceId, workspaceId), eq(comments.id, itemId)));
      return row ? { ...found, ...row } : null;
    }
    case 'message': {
      const [row] = await tx
        .select({ ...project, title: user.name })
        .from(messages)
        .innerJoin(user, eq(user.id, messages.authorId))
        .innerJoin(projects, inProject(messages))
        .where(and(eq(messages.workspaceId, workspaceId), eq(messages.id, itemId)));
      return row ? { ...found, ...row } : null;
    }
    case 'document': {
      const [row] = await tx
        .select({ ...project, title: documents.title, documentId: documents.id })
        .from(documents)
        .innerJoin(projects, inProject(documents))
        .where(and(eq(documents.workspaceId, workspaceId), eq(documents.id, itemId)));
      return row ? { ...found, ...row } : null;
    }
    case 'decision': {
      const [row] = await tx
        .select({ ...project, title: documents.title, documentId: documents.id })
        .from(decisions)
        .innerJoin(
          documents,
          and(
            eq(documents.workspaceId, decisions.workspaceId),
            eq(documents.id, decisions.documentId),
          ),
        )
        .innerJoin(projects, inProject(decisions))
        .where(and(eq(decisions.workspaceId, workspaceId), eq(decisions.id, itemId)));
      return row ? { ...found, ...row } : null;
    }
  }
}

function inProject(table: typeof tasks | typeof messages | typeof documents | typeof decisions) {
  return and(eq(projects.workspaceId, table.workspaceId), eq(projects.id, table.projectId));
}

const EXCERPT = 180;

/** The part of a piece around the first word that was searched. */
export function excerpt(text: string, searched: string): string {
  const plain = text.replace(/\s+/g, ' ').trim();
  if (plain.length <= EXCERPT) return plain;
  const lower = plain.toLowerCase();
  const places = (searched.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [])
    .map((word) => lower.indexOf(word))
    .filter((place) => place >= 0);
  const first = places.length > 0 ? Math.min(...places) : 0;
  // Begin at a word, a little before the match.
  const start = first < 40 ? 0 : plain.indexOf(' ', first - 40) + 1;
  const part = plain.slice(start, start + EXCERPT).trimEnd();
  return `${start > 0 ? '…' : ''}${part}${start + EXCERPT < plain.length ? '…' : ''}`;
}

/** Open tasks of this project with a title that means almost the same. Only a hint. */
export async function findSimilarTasks(
  userId: string,
  workspaceId: string,
  projectId: string,
  title: string,
  log: Log,
): Promise<SimilarTask[]> {
  const meaning = await meaningOf(title, log);
  return withWorkspace(userId, workspaceId, async (tx) => {
    await findProject(tx, workspaceId, projectId);
    if (!meaning) return [];
    const similarity = similarityTo(meaning);
    const found = await tx
      .select({ number: tasks.number, title: tasks.title })
      .from(searchItems)
      .innerJoin(
        tasks,
        and(eq(tasks.workspaceId, searchItems.workspaceId), eq(tasks.id, searchItems.itemId)),
      )
      .where(
        and(
          eq(searchItems.workspaceId, workspaceId),
          eq(searchItems.projectId, projectId),
          eq(searchItems.kind, 'task'),
          eq(searchItems.part, 0), // the title
          ne(tasks.status, 'done'),
          sql`${similarity} >= ${LEAST_SIMILAR_TITLE}`,
        ),
      )
      .orderBy(sql`${similarity} DESC`, asc(tasks.number))
      .limit(10);
    return found.filter((task) => haveSameNumbers(task.title, title)).slice(0, 2);
  });
}
