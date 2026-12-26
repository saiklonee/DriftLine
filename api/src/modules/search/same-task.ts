/** Two titles that are at least this similar may be the same task. Of the 20 real doubles in
    evals/task-pairs.json it finds 16, with 4 wrong hints in 20 pairs that only look alike. */
export const LEAST_SIMILAR_TITLE = 0.71;

/** "Chapter 1" and "Chapter 2" mean almost the same to the model, but are never one task. */
export function haveSameNumbers(one: string, other: string) {
  const numbersOf = (title: string) => (title.match(/\d+/g) ?? []).join(' ');
  return numbersOf(one) === numbersOf(other);
}
