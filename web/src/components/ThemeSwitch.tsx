import { DesktopIcon, MoonIcon, SunIcon } from '@phosphor-icons/react';
import { DropdownMenu } from 'radix-ui';
import { useState, type KeyboardEvent } from 'react';
import { getTheme, setTheme, type Theme } from '../lib/theme';

const themes = [
  { value: 'light', name: 'Light', Icon: SunIcon },
  { value: 'dark', name: 'Dark', Icon: MoonIcon },
  { value: 'system', name: 'Match device', Icon: DesktopIcon },
] as const;

/** One row in the user menu. The highlight glides to the theme you choose. */
export function ThemeSwitch() {
  const [theme, setChosen] = useState(getTheme);
  const position = themes.findIndex(({ value }) => value === theme);

  return (
    <div className="flex h-11 items-center justify-between pr-1 pl-2.5 text-muted">
      <span aria-hidden>Theme</span>
      <DropdownMenu.RadioGroup
        aria-label="Theme"
        value={theme}
        onValueChange={(value) => {
          setTheme(value as Theme);
          setChosen(value as Theme);
        }}
        onKeyDown={moveSideways}
        className="relative flex rounded-[10px] bg-hover p-0.5 ring-1 ring-line ring-inset"
      >
        <span
          aria-hidden
          className="raised absolute top-0.5 left-0.5 h-8 w-10 rounded-lg transition-transform duration-250 ease-[cubic-bezier(0.2,0.9,0.3,1)]"
          style={{ transform: `translateX(${position * 100}%)` }}
        />
        {themes.map(({ value, name, Icon }) => (
          <DropdownMenu.RadioItem
            key={value}
            value={value}
            aria-label={name}
            title={name}
            // Keeps the menu open, so you can compare the themes.
            onSelect={(event) => event.preventDefault()}
            className="relative flex h-8 w-10 items-center justify-center rounded-lg transition-colors hover:text-ink focus-visible:outline-offset-0 data-[state=checked]:text-ink"
          >
            <Icon size={17} weight={theme === value ? 'fill' : 'regular'} aria-hidden />
          </DropdownMenu.RadioItem>
        ))}
      </DropdownMenu.RadioGroup>
    </div>
  );
}

// A menu only knows the up and down keys. These are side by side.
function moveSideways(event: KeyboardEvent) {
  const icon = event.target as HTMLElement;
  if (event.key === 'ArrowRight') (icon.nextElementSibling as HTMLElement | null)?.focus();
  if (event.key === 'ArrowLeft') (icon.previousElementSibling as HTMLElement | null)?.focus();
}
