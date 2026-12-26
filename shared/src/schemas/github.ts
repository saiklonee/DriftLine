import { z } from 'zod';

export const pullRequestStateSchema = z.enum(['draft', 'open', 'merged', 'closed']);
export type PullRequestState = z.infer<typeof pullRequestStateSchema>;

/** Only web addresses. Text from outside must never become a "javascript:" link. */
const webAddressSchema = z.url({ protocol: /^https$/ });

/** A pull request that mentions a task. */
export const pullRequestSchema = z.object({
  /** Such as "acme/shop". */
  repository: z.string(),
  number: z.int(),
  title: z.string(),
  url: webAddressSchema,
  state: pullRequestStateSchema,
  /** Their name on GitHub. */
  author: z.string(),
});
export type PullRequest = z.infer<typeof pullRequestSchema>;
export const pullRequestListSchema = z.array(pullRequestSchema);

/** What a manager pastes into GitHub, and what came of it. */
export const githubConnectionSchema = z.object({
  address: z.string(),
  secret: z.string(),
  /** Null until GitHub has called for the first time. */
  repository: z.string().nullable(),
  connectedBy: z.string(),
  /** False when that person left. GitHub's calls are refused then. */
  isWorking: z.boolean(),
});
export type GithubConnection = z.infer<typeof githubConnectionSchema>;

/** Null means that the project is not connected. */
export const githubSettingSchema = z.object({ connection: githubConnectionSchema.nullable() });
export type GithubSetting = z.infer<typeof githubSettingSchema>;
