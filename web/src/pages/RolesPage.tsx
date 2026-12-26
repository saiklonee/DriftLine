import { PencilSimpleIcon, PlusIcon, TrashIcon } from '@phosphor-icons/react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { can, type Access, type CustomRole } from '@driftline/shared';
import { RoleChip } from '../components/RoleChip';
import { RoleDialog } from '../components/RoleDialog';
import { WorkspaceBar } from '../components/WorkspaceBar';
import { Button } from '../components/ui/Button';
import { Dialog } from '../components/ui/Dialog';
import { FormError, LoadError } from '../components/ui/Messages';
import { deleteRole } from '../lib/api';
import { queryKeys, useMembers, useRoles } from '../lib/queries';
import { admin, asAccess, member, owner, roleAbout, roleKey } from '../lib/roles';
import { useWorkspace } from '../lib/shell';

/** What each role may do. Owners also make their own roles here. */
export function RolesPage() {
  const workspace = useWorkspace();
  const roles = useRoles(workspace.id);
  const mayChange = can(workspace, 'roles.manage');
  // The role that is open in the dialog. "new" is one that does not exist yet.
  const [editing, setEditing] = useState<CustomRole | 'new' | null>(null);
  const [deleting, setDeleting] = useState<CustomRole | null>(null);
  const membersPage = `/w/${workspace.slug}/members`;

  return (
    <>
      <title>{`${workspace.name} roles | Driftline`}</title>
      <WorkspaceBar path={[{ name: 'Members', to: membersPage }, { name: 'Roles' }]} />
      <div className="mx-auto w-full max-w-3xl px-5 py-8 md:px-10 md:py-10">
        <div className="flex min-h-9 items-center justify-between gap-3">
          <h1 className="heading text-2xl">Roles</h1>
          {mayChange && (
            <Button onClick={() => setEditing('new')}>
              <PlusIcon size={16} weight="bold" aria-hidden />
              New role
            </Button>
          )}
        </div>
        <p className="mt-2 max-w-prose leading-relaxed text-pretty text-muted">
          A role says what someone may do in the whole workspace. You give it on the{' '}
          <Link to={membersPage} className="text-accent underline underline-offset-3">
            members page
          </Link>
          . Who manages one project is chosen in the settings of that project.
        </p>

        <section className="mt-8">
          <h2 className="font-medium">{mayChange ? 'Your own roles' : 'Roles of this workspace'}</h2>
          {roles.isPending && <LoadingRoles />}
          {roles.isError && (
            <LoadError error={roles.error} onRetry={() => void roles.refetch()} />
          )}
          {roles.data?.length === 0 && (
            <p className="mt-2 leading-relaxed text-pretty text-muted">
              {mayChange
                ? 'None yet. You could make a “Team lead” who may assign tasks in every project.'
                : 'The owner has not made any.'}
            </p>
          )}
          {roles.data && roles.data.length > 0 && (
            <ul className={listStyle}>
              {roles.data.map((role) => (
                <RoleRow key={role.id} access={asAccess(role)}>
                  {mayChange && (
                    <span className="-mr-2 flex">
                      <Button
                        look="ghost"
                        size="icon"
                        onClick={() => setEditing(role)}
                        aria-label={`Change ${role.name}`}
                      >
                        <PencilSimpleIcon size={17} aria-hidden />
                      </Button>
                      <Button
                        look="ghost"
                        size="icon"
                        onClick={() => setDeleting(role)}
                        aria-label={`Delete ${role.name}`}
                      >
                        <TrashIcon size={17} aria-hidden />
                      </Button>
                    </span>
                  )}
                </RoleRow>
              ))}
            </ul>
          )}
        </section>

        <section className="mt-8">
          <h2 className="font-medium">In every workspace</h2>
          <ul className={listStyle}>
            {[owner, admin, member].map((access) => (
              <RoleRow key={access.role} access={access} />
            ))}
          </ul>
        </section>
      </div>
      {editing && (
        <RoleDialog role={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />
      )}
      {deleting && <DeleteDialog role={deleting} onClose={() => setDeleting(null)} />}
    </>
  );
}

const listStyle = 'mt-3 divide-y divide-line border-y border-line';

/** How many people have exactly this role. */
function usePeopleCount(access: Access) {
  const members = useMembers(useWorkspace().id).data ?? [];
  return members.filter((item) => roleKey(item) === roleKey(access)).length;
}

function RoleRow({ access, children }: { access: Access; children?: ReactNode }) {
  const count = usePeopleCount(access);
  return (
    <li className="flex items-center gap-4 py-3.5">
      <div className="min-w-0 flex-1">
        <span className="flex items-center gap-2.5">
          <RoleChip access={access} />
          <span className="text-[13px] text-muted">
            {count === 0 ? 'Nobody' : count === 1 ? '1 person' : `${count} people`}
          </span>
        </span>
        <p className="mt-1.5 leading-relaxed text-pretty text-muted">{roleAbout(access)}</p>
      </div>
      {children}
    </li>
  );
}

function DeleteDialog({ role, onClose }: { role: CustomRole; onClose: () => void }) {
  const workspace = useWorkspace();
  const queryClient = useQueryClient();
  const count = usePeopleCount(asAccess(role));
  const remove = useMutation({
    mutationFn: () => deleteRole(workspace.id, role.id),
    onSuccess: async () => {
      onClose();
      await queryClient.invalidateQueries({ queryKey: queryKeys.workspaces });
    },
  });
  const people = count === 1 ? '1 person becomes a' : `${count} people become`;
  return (
    <Dialog
      open
      onOpenChange={onClose}
      title={`Delete the role ${role.name}?`}
      description={
        count === 0
          ? 'Nobody has this role now. Open invites for it will give the member role.'
          : `${people} normal member${count === 1 ? '' : 's'} right away, without the extra powers.`
      }
    >
      <div className="mt-6 flex flex-col gap-5">
        <FormError error={remove.error} />
        <div className="flex justify-end gap-2">
          <Button look="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button look="danger" isBusy={remove.isPending} onClick={() => remove.mutate()}>
            {remove.isPending ? 'Deleting…' : 'Delete role'}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

function LoadingRoles() {
  return (
    <div role="status" className={listStyle}>
      <span className="sr-only">Loading roles</span>
      {[1, 2].map((number) => (
        <div key={number} className="flex h-19 animate-pulse flex-col justify-center gap-2.5">
          <div className="h-5 w-28 rounded-lg bg-hover" />
          <div className="h-3.5 w-72 max-w-full rounded bg-hover" />
        </div>
      ))}
    </div>
  );
}
