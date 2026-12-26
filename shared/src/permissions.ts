import type { Access, Role } from './schemas/role.js';

// Which of the three built-in roles may do what. A custom role adds some of these to a
// member. The API uses this to refuse requests, and the web app uses it to hide buttons.
// Only the API's answer protects anything.
const allowedRoles = {
  'workspace.edit': ['owner', 'admin'],
  'workspace.delete': ['owner'],
  'ai.switch': ['owner'],
  'roles.manage': ['owner'],
  'members.manage': ['owner', 'admin'],
  'invites.manage': ['owner', 'admin'],
  'projects.manage': ['owner', 'admin'],
  // Give a task in any project to someone. A project manager may do it in one project.
  'tasks.assign': ['owner', 'admin'],
  // Delete what someone else wrote in a comment or in the chat.
  'discussion.moderate': ['owner', 'admin'],
  'audit.read': ['owner', 'admin'],
} satisfies Record<string, Role[]>;

export type Action = keyof typeof allowedRoles;

export function can({ role, customRole }: Access, action: Action): boolean {
  const roles: Role[] = allowedRoles[action];
  const added: Action[] = customRole?.powers ?? [];
  return roles.includes(role) || added.includes(action);
}

/**
 * Can `mine` do everything that `theirs` can? Nobody may give a role, or change someone
 * who has one, without this. So power never grows by passing it on.
 */
export function hasAllRightsOf(mine: Access, theirs: Access): boolean {
  const actions = Object.keys(allowedRoles) as Action[];
  return actions.every((action) => can(mine, action) || !can(theirs, action));
}

/** May I change or remove this member? */
export function canManageMember(mine: Access, theirs: Access): boolean {
  return can(mine, 'members.manage') && hasAllRightsOf(mine, theirs);
}

/** Someone who wants to change who does a task. `managerId` is of the task's project. */
export type Assigner = Access & { userId: string; managerId: string | null };

export function canAssignAnyone(who: Assigner): boolean {
  return can(who, 'tasks.assign') || who.managerId === who.userId;
}

/** Everyone else may only take a task that nobody has, or give up their own. */
export function canChangeAssignee(who: Assigner, from: string | null, to: string | null): boolean {
  if (canAssignAnyone(who)) return true;
  const takesIt = from === null && to === who.userId;
  const givesItUp = from === who.userId && to === null;
  return takesIt || givesItUp;
}
