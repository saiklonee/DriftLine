import { DotsThreeIcon, PencilSimpleIcon, TrashIcon } from '@phosphor-icons/react';
import { DropdownMenu } from 'radix-ui';
import { menuItemStyle, menuStyle } from '../../lib/menu-style';

type Props = { label: string; onEdit?: () => void; onDelete: () => void };

/** What you can do with something that was said. Only give it to people who may. */
export function SaidMenu({ label, onEdit, onDelete }: Props) {
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger
        aria-label={label}
        // With a mouse it appears when you point at the text. Touch always shows it.
        className="flex size-7 items-center justify-center rounded-lg text-muted transition hover:bg-hover hover:text-ink focus-visible:opacity-100 data-[state=open]:opacity-100 pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100"
      >
        <DotsThreeIcon size={18} weight="bold" aria-hidden />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={4} collisionPadding={14} className={menuStyle}>
          {onEdit && (
            <DropdownMenu.Item onSelect={onEdit} className={menuItemStyle}>
              <PencilSimpleIcon size={17} className="text-muted" aria-hidden />
              Edit
            </DropdownMenu.Item>
          )}
          <DropdownMenu.Item onSelect={onDelete} className={`${menuItemStyle} text-danger`}>
            <TrashIcon size={17} aria-hidden />
            Delete
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
