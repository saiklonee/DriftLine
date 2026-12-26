import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { Approval, Suggestion } from '@driftline/shared';
import { approveSuggestion, refuseSuggestion } from './api';
import { formatShortDay } from './days';
import { queryKeys } from './queries';
import { useWorkspace } from './shell';

/** What it is about, in one sentence. */
export function titleOf({ kind, task, waitsFor, expectedOn, plan }: Suggestion) {
  switch (kind) {
    case 'delay':
      return `${task?.title} may be finished on ${formatShortDay(expectedOn!)}`;
    case 'blocker':
      return `${task?.title} may have to wait for ${waitsFor?.title}`;
    case 'plan':
      return `A plan with ${countText(plan!.tasks.length)}`;
  }
}

export function countText(count: number) {
  return `${count} ${count === 1 ? 'task' : 'tasks'}`;
}

/** Approving or dismissing one suggestion. `error` says why it did not work. */
export function useDecision({ id, projectId }: Suggestion) {
  const workspace = useWorkspace();
  const queryClient = useQueryClient();
  // Also after an error: the task may have changed, and the card has to show that.
  const onSettled = () =>
    Promise.all(
      [
        queryKeys.suggestions(workspace.id),
        queryKeys.tasks(workspace.id, projectId),
        queryKeys.projects(workspace.id),
        queryKeys.risk(workspace.id),
      ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
    );
  const approve = useMutation({
    mutationFn: (approval: Approval) => approveSuggestion(workspace.id, id, approval),
    onSettled,
  });
  const refuse = useMutation({
    mutationFn: () => refuseSuggestion(workspace.id, id),
    onSettled,
  });
  return {
    approve,
    refuse,
    isBusy: approve.isPending || refuse.isPending,
    error: approve.error ?? refuse.error,
    clearError() {
      approve.reset();
      refuse.reset();
    },
  };
}
