import { CheckCircleIcon } from '@phosphor-icons/react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { can, type Workspace } from '@driftline/shared';
import { FolderIcon } from '../components/Folder';
import { RoleChip } from '../components/RoleChip';
import { TopBar } from '../components/TopBar';
import { Button } from '../components/ui/Button';
import { Dialog } from '../components/ui/Dialog';
import { FormError, LoadError } from '../components/ui/Messages';
import { TextField } from '../components/ui/TextField';
import { deleteWorkspace, renameWorkspace } from '../lib/api';
import { folderColor } from '../lib/folder-color';
import { queryKeys, useWorkspaces } from '../lib/queries';

export function WorkspaceSettingsPage() {
  const { slug } = useParams();
  // The address has the readable slug. Your own list says which id it is.
  const workspaces = useWorkspaces();
  if (workspaces.isPending) {
    return (
      <>
        <TopBar />
        <p role="status" className="p-10 text-muted">
          Loading settings…
        </p>
      </>
    );
  }
  if (workspaces.isError) {
    return (
      <>
        <TopBar />
        <LoadError error={workspaces.error} onRetry={() => void workspaces.refetch()} />
      </>
    );
  }

  const workspace = workspaces.data.find((item) => item.slug === slug);
  if (!workspace) return <WorkspaceNotFound />;
  // The key starts the forms fresh when you switch to another workspace.
  return <Settings key={workspace.id} workspace={workspace} />;
}

function Settings({ workspace }: { workspace: Workspace }) {
  return (
    <>
      <title>{`${workspace.name} settings | Driftline`}</title>
      <TopBar path={[workspace.name, 'Settings']} />
      <div className="mx-auto w-full max-w-3xl px-5 py-8 md:px-10 md:py-10">
        <div className="flex items-center gap-4">
          <FolderIcon color={folderColor(workspace.id)} className="h-10 w-12.5 shrink-0" />
          <h1 className="heading min-w-0 text-2xl wrap-anywhere">{workspace.name}</h1>
          <RoleChip role={workspace.role} />
        </div>

        <div className="mt-8 divide-y divide-line border-y border-line">
          <Section title="Name" about="Shown to everyone in the workspace.">
            {can(workspace.role, 'workspace.rename') ? (
              <RenameForm workspace={workspace} />
            ) : (
              <p className="text-muted">Only owners and admins can change these settings.</p>
            )}
          </Section>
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

function WorkspaceNotFound() {
  return (
    <>
      <title>Workspace not found | Driftline</title>
      <TopBar />
      <div className="m-auto max-w-sm px-5 py-20 text-center">
        <h1 className="heading text-2xl">Workspace not found</h1>
        <p className="mt-2 leading-relaxed text-pretty text-muted">
          It may have been deleted, or you may not be a member.
        </p>
        <Link
          to="/"
          className="raised mt-6 inline-flex h-9 items-center rounded-[10px] px-3.5 font-medium"
        >
          Your workspaces
        </Link>
      </div>
    </>
  );
}
