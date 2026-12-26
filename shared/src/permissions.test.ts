import { describe, expect, it } from 'vitest';
import { assignableRoles, can, canChangeAssignee, canManageMember } from './permissions.js';

describe('can', () => {
  it.each([
    ['workspace.edit', { owner: true, admin: true, member: false }],
    ['workspace.delete', { owner: true, admin: false, member: false }],
    ['members.manage', { owner: true, admin: true, member: false }],
    ['invites.manage', { owner: true, admin: true, member: false }],
    ['projects.manage', { owner: true, admin: true, member: false }],
    ['tasks.assign', { owner: true, admin: true, member: false }],
    ['audit.read', { owner: true, admin: true, member: false }],
  ] as const)('%s', (action, expected) => {
    expect({
      owner: can('owner', action),
      admin: can('admin', action),
      member: can('member', action),
    }).toEqual(expected);
  });
});

it.each([
  // mine, theirs, allowed
  ['owner', 'owner', true],
  ['owner', 'admin', true],
  ['owner', 'member', true],
  ['admin', 'owner', false],
  ['admin', 'admin', true],
  ['admin', 'member', true],
  ['member', 'owner', false],
  ['member', 'admin', false],
  ['member', 'member', false],
] as const)('%s manages %s: %s', (mine, theirs, expected) => {
  expect(canManageMember(mine, theirs)).toBe(expected);
});

it('lets only an owner make someone an owner', () => {
  expect(assignableRoles('owner')).toContain('owner');
  expect(assignableRoles('admin')).toEqual(['member', 'admin']);
  expect(assignableRoles('member')).toEqual([]);
});

describe('who may change who does a task', () => {
  it.each([
    // from, to, allowed for a member called "me"
    [null, 'me', true],
    ['me', null, true],
    [null, 'other', false],
    ['me', 'other', false],
    ['other', 'me', false],
    ['other', null, false],
  ])('from %s to %s: a member %s, a project manager and an admin always', (from, to, expected) => {
    const member = { userId: 'me', role: 'member', managerId: 'boss' } as const;
    expect(canChangeAssignee(member, from, to)).toBe(expected);
    expect(canChangeAssignee({ ...member, managerId: 'me' }, from, to)).toBe(true);
    expect(canChangeAssignee({ ...member, role: 'admin' }, from, to)).toBe(true);
  });
});
