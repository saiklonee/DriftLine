import { describe, expect, it } from 'vitest';
import { wouldMakeCircle, type Link } from './dependencies.js';

/** "b>a" means: b waits for a. */
function link(text: string): Link {
  const [taskId, dependsOnId] = text.split('>') as [string, string];
  return { taskId, dependsOnId };
}

describe('wouldMakeCircle', () => {
  it.each([
    ['a task that waits for itself', [], 'a>a', true],
    ['two tasks that wait for each other', ['b>a'], 'a>b', true],
    ['a circle through other tasks', ['b>a', 'c>b', 'd>c'], 'a>d', true],
    ['a link in the same direction', ['b>a', 'c>b'], 'c>a', false],
    ['two ways to the same task', ['b>a', 'c>a', 'd>b'], 'd>c', false],
    ['tasks that have nothing to do with each other', ['b>a'], 'd>c', false],
  ])('%s: %o + %s is %s', (_, links, added, expected) => {
    expect(wouldMakeCircle(links.map(link), link(added))).toBe(expected);
  });

  it('is fast for a long chain and for many ways to the same task', () => {
    const chain = Array.from({ length: 1000 }, (_, i) => link(`t${i + 1}>t${i}`));
    const shortcuts = Array.from({ length: 998 }, (_, i) => link(`t${i + 2}>t${i}`));
    expect(wouldMakeCircle([...chain, ...shortcuts], link('t0>t1000'))).toBe(true);
    expect(wouldMakeCircle([...chain, ...shortcuts], link('t1000>x'))).toBe(false);
  });
});
