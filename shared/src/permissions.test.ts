import { describe, expect, it } from 'vitest';
import {
  can,
  canChangeAssignee,
  canManageMember,
  hasAllRightsOf,
  type Action,
} from './permissions.js';
import { powerSchema, type Access, type Power } from './schemas/role.js';

const owner: Access = { role: 'owner', customRole: null };
const admin: Access = { role: 'admin', customRole: null };
const member: Access = { role: 'member', customRole: null };
const custom = (...powers: Power[]): Access => ({
  role: 'member',
  customRole: { id: 'x', name: 'Team lead', powers },
});

describe('can', () => {
  it.each([
    ['workspace.edit', { owner: true, admin: true, member: false }],
    ['workspace.delete', { owner: true, admin: false, member: false }],
    ['roles.manage', { owner: true, admin: false, member: false }],
    ['members.manage', { owner: true, admin: true, member: false }],
    ['invites.manage', { owner: true, admin: true, member: false }],
    ['projects.manage', { owner: true, admin: true, member: false }],
    ['tasks.assign', { owner: true, admin: true, member: false }],
    ['discussion.moderate', { owner: true, admin: true, member: false }],
    ['audit.read', { owner: true, admin: true, member: false }],
  ] as const)('%s', (action, expected) => {
    expect({
      owner: can(owner, action),
      admin: can(admin, action),
      member: can(member, action),
    }).toEqual(expected);
  });

  it.each(powerSchema.options)('a custom role with only %s adds that and nothing else', (power) => {
    const others = powerSchema.options.filter((other) => other !== power);
    expect(can(custom(power), power)).toBe(true);
    expect(others.filter((other) => can(custom(power), other))).toEqual([]);
  });

  it('a custom role never reaches what only owners and admins do', () => {
    const everything = custom(...powerSchema.options);
    const reserved: Action[] = [
      'workspace.edit',
      'workspace.delete',
      'roles.manage',
      'members.manage',
    ];
    expect(reserved.filter((action) => can(everything, action))).toEqual([]);
  });
});

it.each([
  // name, mine, theirs, allowed
  ['an owner, an owner', owner, owner, true],
  ['an owner, an admin', owner, admin, true],
  ['an admin, an owner', admin, owner, false],
  ['an admin, an admin', admin, admin, true],
  ['an admin, a member', admin, member, true],
  ['an admin, someone with every power', admin, custom(...powerSchema.options), true],
  ['a member, a member', member, member, false],
  ['someone with every power, a member', custom(...powerSchema.options), member, false],
])('who may change or remove whom: %s', (_name, mine, theirs, expected) => {
  expect(canManageMember(mine, theirs)).toBe(expected);
});

it('lets nobody give more power than they have', () => {
  const recruiter = custom('invites.manage', 'audit.read');
  expect(hasAllRightsOf(recruiter, member)).toBe(true);
  expect(hasAllRightsOf(recruiter, custom('audit.read'))).toBe(true);
  expect(hasAllRightsOf(recruiter, custom('audit.read', 'tasks.assign'))).toBe(false);
  expect(hasAllRightsOf(recruiter, admin)).toBe(false);
  expect(hasAllRightsOf(admin, owner)).toBe(false);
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
  ])('from %s to %s: a member %s, whoever may assign always', (from, to, expected) => {
    const me = { ...member, userId: 'me', managerId: 'boss' };
    expect(canChangeAssignee(me, from, to)).toBe(expected);
    expect(canChangeAssignee({ ...me, managerId: 'me' }, from, to)).toBe(true);
    expect(canChangeAssignee({ ...me, ...admin }, from, to)).toBe(true);
    expect(canChangeAssignee({ ...me, ...custom('tasks.assign') }, from, to)).toBe(true);
  });
});
