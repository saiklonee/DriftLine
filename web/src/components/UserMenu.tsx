import { CaretUpDownIcon, PlugsConnectedIcon, SignOutIcon, UserCircleIcon } from '@phosphor-icons/react';
import { DropdownMenu } from 'radix-ui';
import type { CurrentUser } from '@driftline/shared';
import { Avatar } from './Avatar';
import { ThemeSwitch } from './ThemeSwitch';

type Props = {
  user: CurrentUser;
  onProfile: () => void;
  onConnections: () => void;
  onLogOut: () => void;
};

export function UserMenu({ user, onProfile, onConnections, onLogOut }: Props) {
  return (
    // Not modal: the page behind stays readable for screen readers.
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger className="flex w-full items-center gap-2.5 rounded-xl p-2 text-left transition-colors hover:bg-hover data-[state=open]:bg-hover">
        <Avatar name={user.name} image={user.image} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{user.name}</span>
          <span className="block truncate text-xs text-muted">
            {user.isGuest ? 'No account needed' : user.email}
          </span>
        </span>
        <CaretUpDownIcon size={14} className="shrink-0 text-muted" aria-hidden />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          side="top"
          align="start"
          sideOffset={14}
          collisionPadding={14}
          className="floating z-50 w-60 animate-pop rounded-xl p-1.5"
        >
          <DropdownMenu.Item onSelect={onProfile} className={itemStyle}>
            <UserCircleIcon size={17} aria-hidden />
            Your profile
          </DropdownMenu.Item>
          <DropdownMenu.Item onSelect={onConnections} className={itemStyle}>
            <PlugsConnectedIcon size={17} aria-hidden />
            Connect Claude
          </DropdownMenu.Item>
          <DropdownMenu.Separator className="-mx-1.5 my-1.5 h-px bg-line" />
          <ThemeSwitch />
          <DropdownMenu.Separator className="-mx-1.5 my-1.5 h-px bg-line" />
          <DropdownMenu.Item onSelect={onLogOut} className={itemStyle}>
            <SignOutIcon size={17} aria-hidden />
            Log out
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

const itemStyle =
  'flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-muted outline-none data-highlighted:bg-hover data-highlighted:text-ink';
