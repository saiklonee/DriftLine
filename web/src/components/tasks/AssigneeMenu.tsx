import { CaretDownIcon, UserCircleDashedIcon } from '@phosphor-icons/react';
import { DropdownMenu } from 'radix-ui';
import type { Member } from '@driftline/shared';
import { cn } from '../../lib/cn';
import { menuItemStyle, menuStyle } from '../../lib/menu-style';
import { Avatar } from '../Avatar';
import { buttonStyle } from '../ui/Button';

type Props = {
  members: Member[];
  assigneeId: string | null;
  onChange: (userId: string | null) => void;
};

const NOBODY = 'nobody';

export function AssigneeMenu({ members, assigneeId, onChange }: Props) {
  const assignee = members.find((member) => member.userId === assigneeId);
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        aria-label={`Assigned to ${assignee?.name ?? 'nobody'}. Change`}
        className={buttonStyle({ look: 'quiet', className: 'max-w-full min-w-0 shrink pl-2' })}
      >
        <Face member={assignee} />
        <span className="truncate">{assignee?.name ?? 'Nobody yet'}</span>
        <CaretDownIcon size={11} className="shrink-0 text-muted" aria-hidden />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="start"
          sideOffset={8}
          collisionPadding={14}
          className={`${menuStyle} max-h-80 w-60 overflow-y-auto`}
        >
          <DropdownMenu.RadioGroup
            value={assigneeId ?? NOBODY}
            onValueChange={(value) => onChange(value === NOBODY ? null : value)}
          >
            {[undefined, ...members].map((member) => (
              <DropdownMenu.RadioItem
                key={member?.userId ?? NOBODY}
                value={member?.userId ?? NOBODY}
                className={cn(menuItemStyle, 'h-auto min-h-9 py-1')}
              >
                <Face member={member} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{member?.name ?? 'Nobody'}</span>
                  {member?.jobTitle && (
                    <span className="block truncate text-xs text-muted">{member.jobTitle}</span>
                  )}
                </span>
                <DropdownMenu.ItemIndicator className="size-1.5 rounded-full bg-accent" />
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

function Face({ member }: { member?: Member }) {
  if (!member) return <UserCircleDashedIcon size={22} className="shrink-0 text-muted" aria-hidden />;
  return <Avatar name={member.name} image={member.image} className="size-5.5 text-[8px]" />;
}
