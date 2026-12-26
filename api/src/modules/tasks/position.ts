/**
 * A number between two neighbours, so that moving a card changes one row and not the
 * whole column. Null means there is no number left between them: after about 50 moves
 * into the same gap, the computer cannot store a smaller step.
 */
export function positionBetween(above?: number, below?: number): number | null {
  if (above === undefined && below === undefined) return 1;
  if (above === undefined) return below! - 1;
  if (below === undefined) return above + 1;
  const middle = (above + below) / 2;
  return middle > above && middle < below ? middle : null;
}
