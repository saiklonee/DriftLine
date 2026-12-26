/** "taskId waits for dependsOnId". */
export type Link = { taskId: string; dependsOnId: string };

/**
 * Would "taskId waits for dependsOnId" close a circle? It does when dependsOnId is
 * already waiting for taskId, directly or through other tasks. So start there and
 * follow the links.
 */
export function wouldMakeCircle(links: Link[], { taskId, dependsOnId }: Link): boolean {
  const waitsFor = new Map<string, string[]>();
  for (const link of links) {
    waitsFor.set(link.taskId, [...(waitsFor.get(link.taskId) ?? []), link.dependsOnId]);
  }

  const toVisit = [dependsOnId];
  const visited = new Set<string>();
  while (toVisit.length > 0) {
    const current = toVisit.pop()!;
    if (current === taskId) return true;
    if (visited.has(current)) continue;
    visited.add(current);
    toVisit.push(...(waitsFor.get(current) ?? []));
  }
  return false;
}
