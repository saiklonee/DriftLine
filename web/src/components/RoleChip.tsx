import {
  CrownSimpleIcon,
  IdentificationBadgeIcon,
  UserIcon,
  WrenchIcon,
} from '@phosphor-icons/react';
import type { Access } from '@driftline/shared';
import { roleName } from '../lib/roles';
import { Chip } from './ui/Chip';

const looks = {
  owner: { tone: 'violet', Icon: CrownSimpleIcon },
  admin: { tone: 'accent', Icon: WrenchIcon },
  custom: { tone: 'teal', Icon: IdentificationBadgeIcon },
  member: { tone: 'neutral', Icon: UserIcon },
} as const;

function lookOf({ role, customRole }: Access) {
  return looks[customRole ? 'custom' : role];
}

/** The icon and the name of a role. */
export function RoleLabel({ access }: { access: Access }) {
  const { Icon } = lookOf(access);
  return (
    <>
      <Icon size={13} weight="fill" className="shrink-0" aria-hidden />
      <span className="truncate">{roleName(access)}</span>
    </>
  );
}

export function RoleChip({ access }: { access: Access }) {
  return (
    <Chip tone={lookOf(access).tone}>
      <RoleLabel access={access} />
    </Chip>
  );
}
