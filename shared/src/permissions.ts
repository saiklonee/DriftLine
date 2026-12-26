import type { Role } from './schemas/workspace.js';

// Which roles may do what. The API uses this to refuse requests, and the web
// app uses it to hide buttons. Only the API's answer protects anything.
const allowedRoles = {
  'workspace.rename': ['owner', 'admin'],
  'workspace.delete': ['owner'],
} satisfies Record<string, Role[]>;

export type Action = keyof typeof allowedRoles;

export function can(role: Role, action: Action): boolean {
  const roles: Role[] = allowedRoles[action];
  return roles.includes(role);
}
