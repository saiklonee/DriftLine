import { describe, expect, it } from 'vitest';
import { positionBetween } from './position.js';

describe('positionBetween', () => {
  it.each([
    ['an empty column', undefined, undefined, 1],
    ['the top', undefined, 5, 4],
    ['the bottom', 5, undefined, 6],
    ['the middle', 1, 2, 1.5],
    ['two cards that share a place', 3, 3, null],
  ])('%s', (_, above, below, expected) => {
    expect(positionBetween(above, below)).toBe(expected);
  });

  it('finds at least 50 places in one gap before it gives up', () => {
    let below = 2;
    let moves = 0;
    for (let next = positionBetween(1, below); next; next = positionBetween(1, below)) {
      below = next;
      moves += 1;
    }
    expect(moves).toBeGreaterThanOrEqual(50);
  });
});
