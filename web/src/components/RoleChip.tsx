import { CrownSimpleIcon, UserIcon, WrenchIcon } from '@phosphor-icons/react';
import type { Role } from '@driftline/shared';
import { Chip } from './ui/Chip';

const looks = {
  owner: { name: 'Owner', tone: 'violet', Icon: CrownSimpleIcon },
  admin: { name: 'Admin', tone: 'accent', Icon: WrenchIcon },
  member: { name: 'Member', tone: 'neutral', Icon: UserIcon },
} as const;

/** "admin" becomes "Admin". */
export function roleName(role: Role) {
  return looks[role].name;
}

/** The icon and the name of a role. */
export function RoleLabel({ role }: { role: Role }) {
  const { name, Icon } = looks[role];
  return (
    <>
      <Icon size={13} weight="fill" aria-hidden />
      {name}
    </>
  );
}

export function RoleChip({ role }: { role: Role }) {
  return (
    <Chip tone={looks[role].tone}>
      <RoleLabel role={role} />
    </Chip>
  );
}
