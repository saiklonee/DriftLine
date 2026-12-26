import { BriefcaseIcon, CaretDownIcon, SignOutIcon, UserMinusIcon } from '@phosphor-icons/react';
import { DropdownMenu } from 'radix-ui';
import { useId, useState } from 'react';
import { assignableRoles, canManageMember, type Member, type Role } from '@driftline/shared';
import { roleAbout } from '../lib/role-about';
import { RoleLabel } from './RoleChip';
import { buttonStyle } from './ui/Button';
import { Spinner } from './ui/Spinner';

type Props = {
  member: Member;
  myRole: Role;
  isMe: boolean;
  /** The only owner has to stay one. The API refuses it too; this says so earlier. */
  isOnlyOwner: boolean;
  /** The role that is being saved right now. */
  savingRole?: Role;
  onChangeRole: (role: Role) => void;
  onEditJobTitle: () => void;
  onRemove: () => void;
};

/** Shows a person's role. Opens the choices you have for them. */
export function MemberMenu({
  member,
  myRole,
  isMe,
  isOnlyOwner,
  savingRole,
  onChangeRole,
  onEditJobTitle,
  onRemove,
}: Props) {
  const roles = canManageMember(myRole, member.role) ? assignableRoles(myRole) : [];
  const [isOpen, setIsOpen] = useState(false);
  const noteId = useId();
  const isSaving = savingRole !== undefined;

  return (
    <DropdownMenu.Root
      modal={false}
      open={isOpen}
      onOpenChange={(open) => setIsOpen(open && !isSaving)}
    >
      <DropdownMenu.Trigger
        aria-label={`${member.name}: ${member.role}. ${isSaving ? 'Saving' : 'Change'}`}
        aria-busy={isSaving || undefined}
        aria-disabled={isSaving || undefined}
        className={buttonStyle({ look: 'quiet', className: 'h-8 gap-1.5 px-2.5 text-[13px]' })}
      >
        <RoleLabel role={savingRole ?? member.role} />
        {isSaving ? (
          <Spinner size={13} />
        ) : (
          <CaretDownIcon size={11} className="text-muted" aria-hidden />
        )}
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={10}
          collisionPadding={14}
          aria-describedby={isOnlyOwner ? noteId : undefined}
          className="floating z-50 w-72 animate-pop rounded-xl p-1.5"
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
                value={member.role}
                onValueChange={(role) => onChangeRole(role as Role)}
              >
                {roles.map((role) => (
                  <DropdownMenu.RadioItem
                    key={role}
                    value={role}
                    disabled={isOnlyOwner && role !== 'owner'}
                    className={`${itemStyle} py-2`}
                  >
                    <span className="flex-1">
                      <span className="flex items-center gap-1.5 font-medium text-ink">
                        <RoleLabel role={role} />
                      </span>
                      <span className="mt-0.5 block text-xs text-muted">{roleAbout[role]}</span>
                    </span>
                    <DropdownMenu.ItemIndicator className="size-1.5 rounded-full bg-accent" />
                  </DropdownMenu.RadioItem>
                ))}
              </DropdownMenu.RadioGroup>
              <DropdownMenu.Separator className="-mx-1.5 my-1.5 h-px bg-line" />
            </>
          )}
          <DropdownMenu.Item onSelect={onEditJobTitle} className={`${itemStyle} h-9`}>
            <BriefcaseIcon size={17} className="text-muted" aria-hidden />
            {member.jobTitle ? 'Change job title' : 'Add job title'}
          </DropdownMenu.Item>
          <DropdownMenu.Item
            onSelect={onRemove}
            disabled={isOnlyOwner}
            className={`${itemStyle} h-9 text-danger`}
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
