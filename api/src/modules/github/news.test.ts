import { describe, expect, it } from 'vitest';
import { pullRequestEvent } from '../../test/github.js';
import { findTaskNumbers, readNews } from './news.js';

describe('finding tasks', () => {
  it.each([
    ['Fix the login (T-12)', [12]],
    ['t-12 and T-7, again T-12', [12, 7]],
    ['branch t-12-login', [12]],
    ['feature/T-12', [12]],
    ['#12, T12, T - 12', []],
    ['SHIRT-12, part-3 and 1T-4', []],
    ['T-1234567', []],
    ['', []],
  ])('in "%s"', (text, numbers) => {
    expect(findTaskNumbers(text)).toEqual(numbers);
  });

  it('looks at the title, the text and the branch', () => {
    const event = pullRequestEvent({ title: 'T-1', body: 'and T-2', head: { ref: 't-3' } });
    expect(readNews('pull_request', event)?.pullRequest?.taskNumbers).toEqual([1, 2, 3]);
  });
});

describe('reading a pull request', () => {
  it.each([
    ['open', {}],
    ['draft', { draft: true }],
    ['merged', { state: 'closed', merged_at: '2027-01-06T10:00:00Z' }],
    ['closed', { state: 'closed' }],
    ['closed', { state: 'closed', draft: true }],
  ])('says %s', (state, changes) => {
    expect(readNews('pull_request', pullRequestEvent(changes))?.pullRequest?.state).toBe(state);
  });

  it('does not need an author, because accounts can be deleted', () => {
    expect(readNews('pull_request', pullRequestEvent({ user: null }))?.pullRequest?.author).toBe('ghost');
  });

  it('refuses an address that could run something in the browser', () => {
    const event = pullRequestEvent({ html_url: 'javascript:alert(1)' });
    expect(() => readNews('pull_request', event)).toThrow();
  });

  it('leaves other events alone', () => {
    expect(readNews('push', { anything: true })).toBeNull();
    expect(readNews(undefined, {})).toBeNull();
  });
});
