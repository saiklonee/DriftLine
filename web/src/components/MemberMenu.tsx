import { BriefcaseIcon, CaretDownIcon, SignOutIcon, UserMinusIcon } from '@phosphor-icons/react';
import { DropdownMenu } from 'radix-ui';
import { useId, useState } from 'react';
import { canManageMember, type Access, type Member } from '@driftline/shared';
import { roleAbout, roleKey, roleName, useRolesToGive } from '../lib/roles';
import { useWorkspace } from '../lib/shell';
import { RoleLabel } from './RoleChip';
import { buttonStyle } from './ui/Button';
import { Spinner } from './ui/Spinner';

type Props = {
  member: Member;
  isMe: boolean;
  /** The only owner has to stay one. The API refuses it too; this says so earlier. */
  isOnlyOwner: boolean;
  /** The role that is being saved right now. */
  saving?: Access;
  onChangeRole: (access: Access) => void;
  onEditJobTitle: () => void;
  onRemove: () => void;
};

/** Shows a person's role. Opens the choices you have for them. */
export function MemberMenu({
  member,
  isMe,
  isOnlyOwner,
  saving,
  onChangeRole,
  onEditJobTitle,
  onRemove,
}: Props) {
  const workspace = useWorkspace();
  const rolesToGive = useRolesToGive(workspace.id, workspace);
  const roles = canManageMember(workspace, member) ? rolesToGive : [];
  const [isOpen, setIsOpen] = useState(false);
  const noteId = useId();
  const isSaving = saving !== undefined;

  return (
    <DropdownMenu.Root
      modal={false}
      open={isOpen}
      onOpenChange={(open) => setIsOpen(open && !isSaving)}
    >
      <DropdownMenu.Trigger
        aria-label={`${member.name}: ${roleName(member)}. ${isSaving ? 'Saving' : 'Change'}`}
        aria-busy={isSaving || undefined}
        aria-disabled={isSaving || undefined}
        className={buttonStyle({ look: 'quiet', className: 'h-8 max-w-36 gap-1.5 px-2.5 text-[13px] sm:max-w-60' })}
      >
        <RoleLabel access={saving ?? member} />
        {isSaving ? (
          <Spinner size={13} />
        ) : (
          <CaretDownIcon size={11} className="shrink-0 text-muted" aria-hidden />
        )}
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={10}
          collisionPadding={14}
          aria-describedby={isOnlyOwner ? noteId : undefined}
          className="floating z-50 flex max-h-(--radix-dropdown-menu-content-available-height) w-72 animate-pop flex-col rounded-xl p-1.5"
        >
          {isOnlyOwner && (
            <p id={noteId} className="px-2.5 pt-1.5 pb-2 text-[13px] leading-relaxed text-pretty">
              You are the only owner. Make someone else an owner before you change your role or
              leave.
            </p>
          )}
          {roles.length > 0 && (
            <>
              <DropdownMenu.RadioGroup
                aria-label="Role"
                // With many roles only this part scrolls, so the rest stays in view.
                className="min-h-24 overflow-y-auto"
                value={roleKey(member)}
                onValueChange={(key) => onChangeRole(roles.find((role) => roleKey(role) === key)!)}
              >
                {roles.map((role) => (
                  <DropdownMenu.RadioItem
                    key={roleKey(role)}
                    value={roleKey(role)}
                    disabled={isOnlyOwner && role.role !== 'owner'}
                    className={`${itemStyle} py-2`}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5 font-medium text-ink">
                        <RoleLabel access={role} />
                      </span>
                      <span className="mt-0.5 block text-xs text-muted">{roleAbout(role)}</span>
                    </span>
                    <DropdownMenu.ItemIndicator className="size-1.5 shrink-0 rounded-full bg-accent" />
                  </DropdownMenu.RadioItem>
                ))}
              </DropdownMenu.RadioGroup>
              <DropdownMenu.Separator className="-mx-1.5 my-1.5 h-px shrink-0 bg-line" />
            </>
          )}
          <DropdownMenu.Item onSelect={onEditJobTitle} className={`${itemStyle} h-9 shrink-0`}>
            <BriefcaseIcon size={17} className="text-muted" aria-hidden />
            {member.jobTitle ? 'Change job title' : 'Add job title'}
          </DropdownMenu.Item>
          <DropdownMenu.Item
            onSelect={onRemove}
            disabled={isOnlyOwner}
            className={`${itemStyle} h-9 shrink-0 text-danger`}
          >
            {isMe ? <SignOutIcon size={17} aria-hidden /> : <UserMinusIcon size={17} aria-hidden />}
            {isMe ? 'Leave workspace' : 'Remove from workspace'}
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

const itemStyle =
  'flex items-center gap-2.5 rounded-lg px-2.5 outline-none data-highlighted:bg-hover data-disabled:cursor-not-allowed data-disabled:opacity-50';
