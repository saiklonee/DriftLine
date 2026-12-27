import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { Approval, Meeting, MergedPullRequest, Suggestion } from '@driftline/shared';
import { approveSuggestion, refuseSuggestion } from './api';
import { formatShortDay } from './days';
import { queryKeys } from './queries';
import { useWorkspace } from './shell';

/** What it is about, in one sentence. */
export function titleOf({ kind, task, waitsFor, expectedOn, plan, meeting, source }: Suggestion) {
  switch (kind) {
    case 'delay':
      return `${task?.title} may be finished on ${formatShortDay(expectedOn!)}`;
    case 'blocker':
      return `${task?.title} may have to wait for ${waitsFor?.title}`;
    case 'plan':
      return `A plan with ${countText(plan!.tasks.length)}`;
    case 'meeting':
      // Its words are gone when the meeting was deleted.
      return meeting ? `${meetingText(meeting)} from “${source}”` : 'Something from a meeting';
    case 'done':
      return `${task?.title} may be done`;
  }
}

/** "2 decisions and 3 tasks" */
export function meetingText({ decisions, tasks }: Pick<Meeting, 'decisions' | 'tasks'>) {
  return [
    decisions.length > 0 && countText(decisions.length, 'decision'),
    tasks.length > 0 && countText(tasks.length),
  ]
    .filter(Boolean)
    .join(' and ');
}

/** "acme/shop#5", the way GitHub writes it. */
export function pullRequestName({ repository, number }: MergedPullRequest) {
  return `${repository}#${number}`;
}

export function countText(count: number, name = 'task') {
  return `${count} ${name}${count === 1 ? '' : 's'}`;
}

type AfterDecision = {
  /** Runs once the API said yes. */
  onApproved?: () => void;
  onRefused?: () => void;
};

/**
 * Approving or dismissing one suggestion. `error` says why it did not work.
 *
 * What happens next, such as opening another page, goes into `after` and not into
 * `mutate(…, { onSuccess })`. The refresh below can take the component off the page before
 * the mutation reports back, and TanStack Query then skips the callbacks given to `mutate`.
 * The ones given here always run, and they run before that refresh.
 */
export function useDecision({ id, projectId }: Suggestion, after: AfterDecision = {}) {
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
        queryKeys.documents(workspace.id),
      ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
    );
  const approve = useMutation({
    mutationFn: (approval: Approval) => approveSuggestion(workspace.id, id, approval),
    onSuccess: after.onApproved,
    onSettled,
  });
  const refuse = useMutation({
    mutationFn: () => refuseSuggestion(workspace.id, id),
    onSuccess: after.onRefused,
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
