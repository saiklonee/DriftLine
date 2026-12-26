import { CheckCircleIcon } from '@phosphor-icons/react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { can, type Workspace } from '@driftline/shared';
import { PictureField } from '../components/PictureField';
import { RoleChip } from '../components/RoleChip';
import { WorkspaceBar } from '../components/WorkspaceBar';
import { Button } from '../components/ui/Button';
import { Dialog } from '../components/ui/Dialog';
import { FormError } from '../components/ui/Messages';
import { TextField } from '../components/ui/TextField';
import { WorkspaceIcon } from '../components/WorkspaceIcon';
import { changeLogo, deleteWorkspace, renameWorkspace } from '../lib/api';
import { queryKeys } from '../lib/queries';
import { useWorkspace } from '../lib/shell';

export function WorkspaceSettingsPage() {
  const workspace = useWorkspace();
  return (
    <>
      <title>{`${workspace.name} settings | Driftline`}</title>
      <WorkspaceBar page="Settings" />
      <div className="mx-auto w-full max-w-3xl px-5 py-8 md:px-10 md:py-10">
        <div className="flex items-center gap-4">
          <WorkspaceIcon workspace={workspace} size="large" />
          <h1 className="heading min-w-0 text-2xl wrap-anywhere">{workspace.name}</h1>
          <RoleChip role={workspace.role} />
        </div>

        {!can(workspace.role, 'workspace.edit') && (
          <p className="mt-3 text-muted">Only owners and admins can change these settings.</p>
        )}

        <div className="mt-8 divide-y divide-line border-y border-line">
          {can(workspace.role, 'workspace.edit') && (
            <>
              <Section title="Logo" about="Shown on the folder, in the sidebar and on invites.">
                <LogoField workspace={workspace} />
              </Section>
              <Section title="Name" about="Shown to everyone in the workspace.">
                <RenameForm workspace={workspace} />
              </Section>
            </>
          )}
          <Section title="Address" about="Stays the same when you rename, so links keep working.">
            <p className="wrap-anywhere">
              <span className="text-muted">{window.location.host}</span>/w/{workspace.slug}
            </p>
          </Section>
          {can(workspace.role, 'workspace.delete') && (
            <Section
              title="Delete workspace"
              about="Everyone loses access right away, and you cannot undo this here."
            >
              <DeleteWorkspace workspace={workspace} />
            </Section>
          )}
        </div>
      </div>
    </>
  );
}

type SectionProps = { title: string; about: string; children: ReactNode };

function Section({ title, about, children }: SectionProps) {
  return (
    <section className="grid gap-4 py-7 md:grid-cols-[14rem_1fr] md:gap-10">
      <div>
        <h2 className="font-medium">{title}</h2>
        <p className="mt-1 text-[13px] leading-relaxed text-pretty text-muted">{about}</p>
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

function LogoField({ workspace }: { workspace: Workspace }) {
  const queryClient = useQueryClient();
  return (
    <PictureField
      name="logo"
      picture={<WorkspaceIcon workspace={workspace} size="large" />}
      isSet={workspace.logo !== null}
      fit="whole"
      onSave={async (logo) => {
        await changeLogo(workspace.id, logo);
        await queryClient.invalidateQueries({ queryKey: queryKeys.workspaces });
      }}
    />
  );
}

function RenameForm({ workspace }: { workspace: Workspace }) {
  const [name, setName] = useState(workspace.name);
  const queryClient = useQueryClient();
  const rename = useMutation({
    mutationFn: (newName: string) => renameWorkspace(workspace.id, newName),
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.workspaces });
      setName(saved.name);
    },
  });
  const unchanged = name.trim() === '' || name.trim() === workspace.name;

  function submit(event: FormEvent) {
    event.preventDefault();
    rename.mutate(name);
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <TextField
        label="Workspace name"
        hideLabel
        value={name}
        onChange={(event) => {
          setName(event.target.value);
          rename.reset(); // hides the last "Saved" or error
        }}
        maxLength={80}
        autoComplete="off"
        required
      />
      <FormError error={rename.error} />
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={rename.isPending || unchanged}>
          {rename.isPending ? 'Saving…' : 'Save name'}
        </Button>
        <p role="status">
          {rename.isSuccess && (
            <span className="flex animate-fade items-center gap-1.5 text-muted">
              <CheckCircleIcon size={17} weight="fill" className="text-accent" aria-hidden />
              Saved
            </span>
          )}
        </p>
      </div>
    </form>
  );
}

function DeleteWorkspace({ workspace }: { workspace: Workspace }) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <Button look="quiet" onClick={() => setIsOpen(true)} className="text-danger">
        Delete workspace
      </Button>
      <Dialog
        open={isOpen}
        onOpenChange={setIsOpen}
        title={`Delete ${workspace.name}?`}
        description="Everyone loses access right away, and you cannot undo this here."
      >
        <DeleteForm workspace={workspace} onCancel={() => setIsOpen(false)} />
      </Dialog>
    </>
  );
}

type DeleteFormProps = { workspace: Workspace; onCancel: () => void };

function DeleteForm({ workspace, onCancel }: DeleteFormProps) {
  const [confirmName, setConfirmName] = useState('');
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: () => deleteWorkspace(workspace.id, confirmName),
    onSuccess: async () => {
      // Leave first, so this page does not briefly say "not found".
      await navigate('/');
      await queryClient.invalidateQueries({ queryKey: queryKeys.workspaces });
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    remove.mutate();
  }

  return (
    <form onSubmit={submit} className="mt-6 flex flex-col gap-5">
      <TextField
        label={`Type "${workspace.name}" to confirm`}
        value={confirmName}
        onChange={(event) => setConfirmName(event.target.value)}
        autoComplete="off"
        autoFocus
        required
      />
      <FormError error={remove.error} />
      <div className="flex justify-end gap-2">
        <Button look="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          type="submit"
          look="danger"
          disabled={remove.isPending || confirmName !== workspace.name}
        >
          {remove.isPending ? 'Deleting…' : 'Delete workspace'}
        </Button>
      </div>
    </form>
  );
}
