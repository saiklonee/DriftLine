import {
  CaretUpDownIcon,
  DesktopIcon,
  MoonIcon,
  SignOutIcon,
  SunIcon,
  UserCircleIcon,
} from '@phosphor-icons/react';
import { DropdownMenu } from 'radix-ui';
import { useState } from 'react';
import type { CurrentUser } from '@driftline/shared';
import { getTheme, setTheme, type Theme } from '../lib/theme';
import { Avatar } from './Avatar';

const themes = [
  { value: 'system', name: 'Match device', Icon: DesktopIcon },
  { value: 'light', name: 'Light', Icon: SunIcon },
  { value: 'dark', name: 'Dark', Icon: MoonIcon },
] as const;

type Props = { user: CurrentUser; onProfile: () => void; onLogOut: () => void };

export function UserMenu({ user, onProfile, onLogOut }: Props) {
  return (
    // Not modal: the page behind stays readable for screen readers.
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger className="flex w-full items-center gap-2.5 rounded-xl p-2 text-left transition-colors hover:bg-hover data-[state=open]:bg-hover">
        <Avatar name={user.name} image={user.image} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{user.name}</span>
          <span className="block truncate text-xs text-muted">{user.email}</span>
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
          <DropdownMenu.Separator className="-mx-1.5 my-1.5 h-px bg-line" />
          <ThemeChoice />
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
  'flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-muted outline-none data-highlighted:bg-hover data-highlighted:text-ink data-[state=checked]:text-ink';

function ThemeChoice() {
  const [theme, setChosen] = useState(getTheme);
  return (
    <DropdownMenu.RadioGroup
      aria-label="Theme"
      value={theme}
      onValueChange={(value) => {
        setTheme(value as Theme);
        setChosen(value as Theme);
      }}
    >
      <DropdownMenu.Label className="px-2.5 pt-1.5 pb-1 text-xs text-muted">Theme</DropdownMenu.Label>
      {themes.map(({ value, name, Icon }) => (
        <DropdownMenu.RadioItem
          key={value}
          value={value}
          // Keeps the menu open, so you can compare the themes.
          onSelect={(event) => event.preventDefault()}
          className={itemStyle}
        >
          <Icon size={17} weight={theme === value ? 'fill' : 'regular'} aria-hidden />
          {name}
          <DropdownMenu.ItemIndicator className="ml-auto size-1.5 rounded-full bg-accent" />
        </DropdownMenu.RadioItem>
      ))}
    </DropdownMenu.RadioGroup>
  );
}
