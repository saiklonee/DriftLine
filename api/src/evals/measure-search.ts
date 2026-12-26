import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { haveSameNumbers, LEAST_SIMILAR_TITLE } from '../modules/search/same-task.js';
import { embed } from '../search/embed.js';

// npm run search:measure
//
// Where does "similar" end and "the same task" begin? Compares pairs of titles for which we
// know the right answer, and shows how each limit would do. Needs no key and no database.

const pairSchema = z.array(z.object({ one: z.string(), other: z.string(), same: z.boolean() }));
const file = new URL('./task-pairs.json', import.meta.url);
const pairs = pairSchema.parse(JSON.parse(readFileSync(file, 'utf8')));

const measured: ((typeof pairs)[number] & { similarity: number })[] = [];
for (const pair of pairs) {
  const [one, other] = [await embed(pair.one), await embed(pair.other)];
  // Both have the length 1, so this is how much they point in the same direction.
  const similarity = one.reduce((sum, value, index) => sum + value * other[index]!, 0);
  measured.push({ ...pair, similarity });
}

console.table(
  measured
    .toSorted((one, other) => other.similarity - one.similarity)
    .map(({ similarity, ...pair }) => ({ similarity: similarity.toFixed(3), ...pair })),
);

const samePairs = measured.filter((pair) => pair.same).length;
console.table(
  [0.6, 0.65, LEAST_SIMILAR_TITLE, 0.75, 0.8, 0.85].map((limit) => {
    const hinted = measured.filter(
      ({ one, other, similarity }) => similarity >= limit && haveSameNumbers(one, other),
    );
    const right = hinted.filter((pair) => pair.same).length;
    return {
      limit,
      'doubles found': `${right} of ${samePairs}`,
      'wrong hints': `${hinted.length - right} of ${measured.length - samePairs}`,
      'used now': limit === LEAST_SIMILAR_TITLE ? '<--' : '',
    };
  }),
);
