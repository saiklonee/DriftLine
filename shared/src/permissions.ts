import type { Role } from './schemas/workspace.js';

// Which roles may do what. The API uses this to refuse requests, and the web
// app uses it to hide buttons. Only the API's answer protects anything.
const allowedRoles = {
  'workspace.edit': ['owner', 'admin'],
  'workspace.delete': ['owner'],
  'members.manage': ['owner', 'admin'],
  'invites.manage': ['owner', 'admin'],
  'projects.manage': ['owner', 'admin'],
  // Delete what someone else wrote in a comment or in the chat.
  'discussion.moderate': ['owner', 'admin'],
  'audit.read': ['owner', 'admin'],
} satisfies Record<string, Role[]>;

export type Action = keyof typeof allowedRoles;

export function can(role: Role, action: Action): boolean {
  const roles: Role[] = allowedRoles[action];
  return roles.includes(role);
}

/** May someone with role `mine` change or remove a member with role `theirs`? */
export function canManageMember(mine: Role, theirs: Role): boolean {
  if (theirs === 'owner') return mine === 'owner';
  return can(mine, 'members.manage');
}

/** The roles that someone with role `mine` may give to others, least power first. */
export function assignableRoles(mine: Role): Role[] {
  if (mine === 'owner') return ['member', 'admin', 'owner'];
  if (mine === 'admin') return ['member', 'admin'];
  return [];
}
