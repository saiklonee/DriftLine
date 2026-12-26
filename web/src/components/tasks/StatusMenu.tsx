import { CaretDownIcon } from '@phosphor-icons/react';
import { DropdownMenu } from 'radix-ui';
import type { TaskStatus } from '@driftline/shared';
import { menuItemStyle, menuStyle } from '../../lib/menu-style';
import { statuses, statusName } from '../../lib/tasks';
import { buttonStyle } from '../ui/Button';
import { StatusIcon } from './StatusIcon';

type Props = { status: TaskStatus; onChange: (status: TaskStatus) => void };

export function StatusMenu({ status, onChange }: Props) {
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger
        aria-label={`Status: ${statusName[status]}. Change`}
        className={buttonStyle({ look: 'quiet' })}
      >
        <StatusIcon status={status} size={17} />
        {statusName[status]}
        <CaretDownIcon size={11} className="text-muted" aria-hidden />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="start" sideOffset={8} collisionPadding={14} className={menuStyle}>
          <DropdownMenu.RadioGroup
            value={status}
            onValueChange={(value) => onChange(value as TaskStatus)}
          >
            {statuses.map((option) => (
              <DropdownMenu.RadioItem key={option} value={option} className={menuItemStyle}>
                <StatusIcon status={option} size={17} />
                <span className="flex-1">{statusName[option]}</span>
                <DropdownMenu.ItemIndicator className="size-1.5 rounded-full bg-accent" />
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
