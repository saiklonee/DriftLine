import { expect, it } from 'vitest';
import { can } from './permissions.js';

it.each([
  ['owner', 'workspace.rename', true],
  ['owner', 'workspace.delete', true],
  ['admin', 'workspace.rename', true],
  ['admin', 'workspace.delete', false],
  ['member', 'workspace.rename', false],
  ['member', 'workspace.delete', false],
] as const)('%s, %s: %s', (role, action, expected) => {
  expect(can(role, action)).toBe(expected);
});
