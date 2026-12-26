import { CaretDownIcon, UserCircleDashedIcon } from '@phosphor-icons/react';
import { DropdownMenu } from 'radix-ui';
import { useState } from 'react';
import type { Member } from '@driftline/shared';
import { cn } from '../lib/cn';
import { menuItemStyle, menuStyle } from '../lib/menu-style';
import { Avatar } from './Avatar';
import { buttonStyle } from './ui/Button';
import { Spinner } from './ui/Spinner';

type Props = {
  /** What the person is, for screen readers: "Assigned to" or "Project manager:". */
  label: string;
  members: Member[];
  /** Who it is now. Null means nobody. */
  personId: string | null;
  /** The choices you may make. Without it, everyone. The API checks it again. */
  isAllowed?: (userId: string | null) => boolean;
  isSaving?: boolean;
  onChange: (userId: string | null) => void;
};

const NOBODY = 'nobody';

/** Shows one member, and lets you choose another one or nobody. */
export function PersonMenu({
  label,
  members,
  personId,
  isAllowed = () => true,
  isSaving = false,
  onChange,
}: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const person = members.find((member) => member.userId === personId);
  const choices = [undefined, ...members].filter((member) => {
    const id = member?.userId ?? null;
    return id === personId || isAllowed(id);
  });
  const name = person?.name ?? 'Nobody yet';
  const face = (
    <>
      <Face member={person} />
      <span className="truncate">{name}</span>
    </>
  );

  // Nothing to choose, so it is no button either.
  if (choices.length < 2) {
    return (
      <span className="flex h-9 max-w-full min-w-0 items-center gap-2 px-1 font-medium">
        <span className="sr-only">{label}</span>
        {face}
      </span>
    );
  }
  return (
    <DropdownMenu.Root open={isOpen} onOpenChange={(open) => setIsOpen(open && !isSaving)}>
      <DropdownMenu.Trigger
        aria-label={`${label} ${name}. ${isSaving ? 'Saving' : 'Change'}`}
        aria-busy={isSaving || undefined}
        aria-disabled={isSaving || undefined}
        className={buttonStyle({ look: 'quiet', className: 'max-w-full min-w-0 shrink pl-2' })}
      >
        {face}
        {isSaving ? (
          <Spinner size={13} />
        ) : (
          <CaretDownIcon size={11} className="shrink-0 text-muted" aria-hidden />
        )}
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="start"
          sideOffset={8}
          collisionPadding={14}
          className={`${menuStyle} max-h-80 w-60 overflow-y-auto`}
        >
          <DropdownMenu.RadioGroup
            value={personId ?? NOBODY}
            onValueChange={(value) => onChange(value === NOBODY ? null : value)}
          >
            {choices.map((member) => (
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
