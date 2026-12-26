import {
  hasAllRightsOf,
  type Access,
  type CustomRole,
  type Power,
  type Role,
  type RoleChoice,
} from '@driftline/shared';
import { useRoles } from './queries';

// How roles are called and explained, wherever people see or choose one.

const builtIn: Record<Role, { name: string; about: string }> = {
  owner: { name: 'Owner', about: 'Everything, including making roles and deleting the workspace.' },
  admin: { name: 'Admin', about: 'Everything, except making roles and deleting the workspace.' },
  member: { name: 'Member', about: 'Takes part in the work.' },
};

export const powerText: Record<Power, { name: string; about: string }> = {
  'tasks.assign': { name: 'Assign tasks', about: 'Give any task in any project to anyone.' },
  'projects.manage': {
    name: 'Manage projects',
    about: 'Create, change and delete projects, and choose their managers.',
  },
  'invites.manage': {
    name: 'Invite people',
    about: 'Create and cancel invites, for roles that may not do more than this one.',
  },
  'discussion.moderate': {
    name: 'Delete what others wrote',
    about: 'Remove any comment or chat message.',
  },
  'audit.read': { name: 'See the audit log', about: 'Read every change in the workspace.' },
};

export function roleName({ role, customRole }: Access) {
  return customRole?.name ?? builtIn[role].name;
}

export function roleAbout({ role, customRole }: Access) {
  return customRole ? powersInWords(customRole.powers) : builtIn[role].about;
}

// British English has no comma before the last "and".
const list = new Intl.ListFormat('en-GB');

/** "Can assign tasks and see the audit log." */
export function powersInWords(powers: Power[]) {
  if (powers.length === 0) return 'The same as a member.';
  const names = powers.map((power) => powerText[power].name);
  return `Can ${list.format(names.map((name) => name[0]!.toLowerCase() + name.slice(1)))}.`;
}

/** A name for each choice in a menu or a form. */
export function roleKey({ role, customRole }: Access) {
  return customRole?.id ?? role;
}

export function toChoice({ role, customRole }: Access): RoleChoice {
  return { role, customRoleId: customRole?.id ?? null };
}

export function asAccess(customRole: CustomRole): Access {
  return { role: 'member', customRole };
}

export const member: Access = { role: 'member', customRole: null };
export const admin: Access = { role: 'admin', customRole: null };
export const owner: Access = { role: 'owner', customRole: null };

/** The roles that someone with these rights may give to others, least power first. */
export function useRolesToGive(workspaceId: string, mine: Access): Access[] {
  const customRoles = useRoles(workspaceId).data ?? [];
  const all = [member, ...customRoles.map(asAccess), admin, owner];
  return all.filter((access) => hasAllRightsOf(mine, access));
}
