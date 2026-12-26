import type { Role } from '@driftline/shared';

/** One line for each role, wherever people choose one. */
export const roleAbout: Record<Role, string> = {
  owner: 'Everything, including deleting the workspace.',
  admin: 'Invites people, changes roles, sees the audit log.',
  member: 'Takes part in the work.',
};
