import { DrizzleQueryError } from 'drizzle-orm/errors';
import { expect, it } from 'vitest';
import { describeError } from './describe-error.js';

it('keeps the query and the reason, but not the values, of a failed query', () => {
  const reason = Object.assign(new Error('connection refused'), { code: 'ECONNREFUSED' });
  const failed = new DrizzleQueryError('select $1', ['secret-code\n    at secret'], reason);
  // Better Auth wraps the error in one of its own, with the same text.
  const wrapped = new Error(`No session: ${failed.message}`, { cause: failed });

  const log = JSON.stringify(describeError(wrapped));
  expect(log).not.toContain('secret');
  expect(log).toContain('select $1');
  expect(log).toContain('ECONNREFUSED');
  expect(log).toContain('describe-error.test.ts');
});
