import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { can, type Workspace } from '@driftline/shared';
import { CalendarSetting } from '../components/CalendarSetting';
import { NameForm } from '../components/NameForm';
import { PictureField } from '../components/PictureField';
import { RoleChip } from '../components/RoleChip';
import { SettingsSection } from '../components/SettingsSection';
import { WorkspaceBar } from '../components/WorkspaceBar';
import { Button } from '../components/ui/Button';
import { Dialog } from '../components/ui/Dialog';
import { FormError } from '../components/ui/Messages';
import { TextField } from '../components/ui/TextField';
import { WorkspaceIcon } from '../components/WorkspaceIcon';
import { changeLogo, deleteWorkspace, renameWorkspace, switchAi } from '../lib/api';
import { queryKeys, useCurrentUser } from '../lib/queries';
import { useWorkspace } from '../lib/shell';

export function WorkspaceSettingsPage() {
  const workspace = useWorkspace();
  return (
    <>
      <title>{`${workspace.name} settings | Driftline`}</title>
      <WorkspaceBar path={[{ name: 'Settings' }]} />
      <div className="mx-auto w-full max-w-3xl px-5 py-8 md:px-10 md:py-10">
        <div className="flex items-center gap-4">
          <WorkspaceIcon workspace={workspace} size="large" />
          <h1 className="heading min-w-0 text-2xl wrap-anywhere">{workspace.name}</h1>
          <RoleChip access={workspace} />
        </div>

        {!can(workspace, 'workspace.edit') && (
          <p className="mt-3 text-muted">Only owners and admins can change the workspace.</p>
        )}

        <div className="mt-8 divide-y divide-line border-y border-line">
          {can(workspace, 'workspace.edit') && (
            <>
              <SettingsSection
                title="Logo"
                about="Shown on the folder, in the sidebar and on invites."
              >
                <LogoField workspace={workspace} />
              </SettingsSection>
              <SettingsSection title="Name" about="Shown to everyone in the workspace.">
                <RenameForm workspace={workspace} />
              </SettingsSection>
            </>
          )}
          <SettingsSection
            title="Address"
            about="Stays the same when you rename, so links keep working."
          >
            <p className="wrap-anywhere">
              <span className="text-muted">{window.location.host}</span>/w/{workspace.slug}
            </p>
          </SettingsSection>
          <SettingsSection
            title="Calendar"
            about="Your open tasks and the project deadlines, in the calendar you already use."
          >
            <CalendarSetting workspace={workspace} />
          </SettingsSection>
          <SettingsSection
            title="AI"
            about="Finds delays in the project chats, and makes plans from a brief."
          >
            <AiSwitch workspace={workspace} />
          </SettingsSection>
          {can(workspace, 'workspace.delete') && (
            <SettingsSection
              title="Delete workspace"
              about="Everyone loses access right away, and you cannot undo this here."
            >
              <DeleteWorkspace workspace={workspace} />
            </SettingsSection>
          )}
        </div>
      </div>
    </>
  );
}

/** Everyone sees what is read and where it goes. Only the owner can change it. */
function AiSwitch({ workspace }: { workspace: Workspace }) {
  const { isAiEnabled } = workspace;
  const isGuest = useCurrentUser().data?.isGuest;
  const queryClient = useQueryClient();
  const change = useMutation({
    mutationFn: () => switchAi(workspace.id, !isAiEnabled),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.workspaces, exact: true }),
  });
  return (
    <div className="flex flex-col items-start gap-4">
      <p role="status" className="font-medium">
        {isAiEnabled ? 'The AI is on' : 'The AI is off'}
      </p>
      <ul className="flex list-disc flex-col gap-1.5 pl-4 leading-relaxed text-pretty text-muted">
        <li>
          It reads new messages in the project chats. Messages from before it was turned on are
          never read.
        </li>
        <li>
          They go to the AI service Groq, with the names of the members and the titles, dates and
          owners of the tasks. The email addresses of your accounts are not sent.
        </li>
        <li>
          It writes down a recording only when someone uploads one. We do not keep the recording.
        </li>
        <li>It changes nothing by itself. Someone has to approve each suggestion.</li>
      </ul>
      <FormError error={change.error} onClose={change.reset} />
      {isGuest ? (
        <p className="text-[13px] text-muted">
          Guests cannot turn on the AI. The example shows what it found in the chat.
        </p>
      ) : can(workspace, 'ai.switch') ? (
        <Button
          look={isAiEnabled ? 'quiet' : 'primary'}
          isBusy={change.isPending}
          onClick={() => change.mutate()}
        >
          {isAiEnabled
            ? change.isPending ? 'Turning off…' : 'Turn off the AI'
            : change.isPending ? 'Turning on…' : 'Turn on the AI'}
        </Button>
      ) : (
        <p className="text-[13px] text-muted">Only the owner can change this.</p>
      )}
    </div>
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
  const queryClient = useQueryClient();
  return (
    <NameForm
      label="Workspace name"
      hideLabel
      autoComplete="off"
      savedName={workspace.name}
      onSave={async (name) => {
        await renameWorkspace(workspace.id, name);
        await queryClient.invalidateQueries({ queryKey: queryKeys.workspaces });
      }}
    />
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
          isBusy={remove.isPending}
          disabled={confirmName !== workspace.name}
        >
          {remove.isPending ? 'Deleting…' : 'Delete workspace'}
        </Button>
      </div>
    </form>
  );
}
