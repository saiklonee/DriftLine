import { z } from 'zod';
import type { PullRequest, PullRequestState } from '@driftline/shared';

// Reads what GitHub sends. We use a small part of it, and check that part. The rest is not saved.

const repositorySchema = z.object({ full_name: z.string().max(200) });

const pingSchema = z.object({ repository: repositorySchema });

const pullRequestEventSchema = z.object({
  repository: repositorySchema,
  pull_request: z.object({
    number: z.int(),
    title: z.string(),
    body: z.string().nullable(),
    html_url: z.url({ protocol: /^https$/ }),
    state: z.enum(['open', 'closed']),
    draft: z.boolean().default(false),
    merged_at: z.string().nullable(),
    updated_at: z.coerce.date(),
    head: z.object({ ref: z.string() }),
    // Null when that account was deleted.
    user: z.object({ login: z.string() }).nullable(),
  }),
});

export type PullRequestNews = PullRequest & { changedAt: Date; taskNumbers: number[] };
export type News = { repository: string; pullRequest: PullRequestNews | null };

/** Null for the kinds of events that we do not use. */
export function readNews(event: unknown, payload: unknown): News | null {
  // GitHub sends a ping when a webhook is made, so that both sides know that it works.
  if (event === 'ping') {
    return { repository: pingSchema.parse(payload).repository.full_name, pullRequest: null };
  }
  if (event !== 'pull_request') return null;

  const { repository, pull_request: found } = pullRequestEventSchema.parse(payload);
  return {
    repository: repository.full_name,
    pullRequest: {
      repository: repository.full_name,
      number: found.number,
      title: found.title.slice(0, 300),
      url: found.html_url,
      state: stateOf(found),
      author: found.user?.login ?? 'ghost',
      changedAt: found.updated_at,
      taskNumbers: findTaskNumbers([found.title, found.body ?? '', found.head.ref].join('\n')),
    },
  };
}

type State = { state: 'open' | 'closed'; draft: boolean; merged_at: string | null };

function stateOf({ state, draft, merged_at }: State): PullRequestState {
  if (merged_at) return 'merged';
  if (state === 'closed') return 'closed';
  return draft ? 'draft' : 'open';
}

const MOST_TASKS = 20;

/** "Fix the login (T-12)" and the branch "t-12-login" are both about task 12. */
export function findTaskNumbers(text: string): number[] {
  const numbers = [...text.matchAll(/(?<![a-z0-9])T-(\d{1,6})(?!\d)/gi)].map(([, number]) => Number(number));
  return [...new Set(numbers)].slice(0, MOST_TASKS);
}
