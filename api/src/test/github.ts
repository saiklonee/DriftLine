import { createHmac } from 'node:crypto';
import { sendRaw } from './http.js';

// Plays GitHub: the same form and the same signature as in its documentation.

/** The parts of GitHub's documented example that we read, and one that we do not. */
export function pullRequestEvent(changes: object = {}) {
  return {
    action: 'opened',
    repository: { full_name: 'acme/shop' },
    pull_request: {
      number: 5,
      title: 'Fix the login (T-1)',
      body: null,
      html_url: 'https://github.com/acme/shop/pull/5',
      state: 'open',
      draft: false,
      merged_at: null,
      updated_at: '2027-01-06T10:00:00Z',
      head: { ref: 'fix-login' },
      user: { login: 'octocat' },
      ...changes,
    },
  };
}

/** Calls the address of a connection the way GitHub does. */
export function callHook(
  { address, secret }: { address: string; secret: string },
  event: string,
  payload: object,
  { asForm = false } = {},
) {
  const json = JSON.stringify(payload);
  const body = asForm ? new URLSearchParams({ payload: json }).toString() : json;
  return sendRaw('POST', new URL(address).pathname, {
    'content-type': asForm ? 'application/x-www-form-urlencoded' : 'application/json',
    'x-github-event': event,
    'x-hub-signature-256': `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`,
  }, body);
}
