import { GitMergeIcon, GitPullRequestIcon } from '@phosphor-icons/react';
import type { PullRequestState } from '@driftline/shared';
import { usePullRequests } from '../../lib/queries';
import { useWorkspace } from '../../lib/shell';
import { pullRequestName } from '../../lib/suggestions';
import { Chip } from '../ui/Chip';

const states: Record<PullRequestState, { name: string; tone: 'neutral' | 'teal' | 'violet' }> = {
  draft: { name: 'Draft', tone: 'neutral' },
  open: { name: 'Open', tone: 'teal' },
  merged: { name: 'Merged', tone: 'violet' },
  closed: { name: 'Closed', tone: 'neutral' },
};

/** The pull requests on GitHub that mention this task. Most tasks have none, so nothing is
    said while they load, or when that fails: the task itself does not need them. */
export function PullRequests({ taskId }: { taskId: string }) {
  const pullRequests = usePullRequests(useWorkspace().id, taskId).data ?? [];
  if (pullRequests.length === 0) return null;
  return (
    <section>
      <h3 className="mb-2 font-medium">Pull requests</h3>
      <ul className="flex flex-col gap-2">
        {pullRequests.map((pullRequest) => {
          const { title, url, state, author } = pullRequest;
          const Icon = state === 'merged' ? GitMergeIcon : GitPullRequestIcon;
          return (
            <li key={pullRequestName(pullRequest)}>
              <a
                href={url}
                target="_blank"
                rel="noreferrer"
                className="flex items-start gap-2.5 rounded-xl border border-line p-3 transition-colors hover:bg-hover"
              >
                <Icon size={18} className="mt-0.5 shrink-0 text-muted" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block leading-snug font-medium wrap-anywhere">{title}</span>
                  <span className="mt-0.5 block text-[13px] wrap-anywhere text-muted">
                    {pullRequestName(pullRequest)} by {author}
                  </span>
                </span>
                <Chip tone={states[state].tone}>{states[state].name}</Chip>
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
