import type { Expected } from './messages.js';

export type Score = {
  /** Found, with the right task and the right day or blocker. */
  right: number;
  /** Would show a card that is not true. The worst kind of mistake. */
  wrong: number;
  /** Was in the message, but not found. */
  missed: number;
  /** How many of the wrong ones had the right task, but another day or blocker. */
  rightTaskOnly: number;
};

export const noScore: Score = { right: 0, wrong: 0, missed: 0, rightTaskOnly: 0 };

/** A wrong day counts twice: as wrong, and as missed. Nobody gets the right card. */
export function scoreOf(expected: Expected[], found: Expected[]): Score {
  const isIn = (list: Expected[], entry: Expected) => list.some((other) => isSame(other, entry));
  const wrong = found.filter((entry) => !isIn(expected, entry));
  return {
    right: found.length - wrong.length,
    wrong: wrong.length,
    missed: expected.filter((entry) => !isIn(found, entry)).length,
    rightTaskOnly: wrong.filter(({ task }) => expected.some((other) => other.task === task)).length,
  };
}

export function add(one: Score, other: Score): Score {
  return {
    right: one.right + other.right,
    wrong: one.wrong + other.wrong,
    missed: one.missed + other.missed,
    rightTaskOnly: one.rightTaskOnly + other.rightTaskOnly,
  };
}

function isSame(one: Expected, other: Expected) {
  if (one.task !== other.task) return false;
  if ('day' in one) return 'day' in other && one.day === other.day;
  return 'waitsFor' in other && one.waitsFor === other.waitsFor;
}
