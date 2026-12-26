import type { SearchKind } from '@driftline/shared';

/** A piece of something that can be found. */
export type Piece = { kind: SearchKind; itemId: string; text: string };

/** With 60, the first place is worth only a little more than the second. The usual value. */
const FLATTEN = 60;

/**
 * Puts several lists into one order ("reciprocal rank fusion"). Each list gives points by
 * place: 1/61 for the first, 1/62 for the second. What stands in two lists gets both, so it
 * comes first. The points inside a list are not used, because those of a word search and of
 * a meaning search cannot be compared. A thing with several pieces counts with its best one.
 */
export function mergeByPlace(...lists: Piece[][]): Piece[] {
  const found = new Map<string, { piece: Piece; points: number }>();
  for (const list of lists) {
    const seen = new Set<string>();
    for (const piece of list) {
      const key = `${piece.kind}/${piece.itemId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const points = 1 / (FLATTEN + seen.size);
      const known = found.get(key);
      if (known) known.points += points;
      else found.set(key, { piece, points });
    }
  }
  return [...found.values()]
    .toSorted((one, other) => other.points - one.points)
    .map(({ piece }) => piece);
}
