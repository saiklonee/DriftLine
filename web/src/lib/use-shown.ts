import { useState } from 'react';

export const STEP = 50;

/** Draws a long list in parts. The browser gets slow with thousands of rows at once. */
export function useShown<T>(items: T[]) {
  const [limit, setLimit] = useState(STEP);
  return {
    shown: items.slice(0, limit),
    hiddenCount: Math.max(0, items.length - limit),
    showMore: () => setLimit(limit + STEP),
  };
}
