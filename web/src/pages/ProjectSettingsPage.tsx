import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { can, type Project, type Workspace } from '@driftline/shared';
import { DueDateForm } from '../components/DueDateForm';
import { GithubSetting } from '../components/GithubSetting';
import { NameForm } from '../components/NameForm';
import { PersonMenu } from '../components/PersonMenu';
import { PictureField } from '../components/PictureField';
import { ProjectIcon } from '../components/ProjectIcon';
import { SettingsSection } from '../components/SettingsSection';
import { WorkspaceBar } from '../components/WorkspaceBar';
import { Button } from '../components/ui/Button';
import { Dialog } from '../components/ui/Dialog';
import { FormError } from '../components/ui/Messages';
import { changeProject, changeProjectImage, deleteProject } from '../lib/api';
import { queryKeys, useMembers } from '../lib/queries';
import { useProject, useWorkspace } from '../lib/shell';

export function ProjectSettingsPage() {
  const workspace = useWorkspace();
  const project = useProject();
  const address = `/w/${workspace.slug}/p/${project.slug}`;
  return (
    <>
      <title>{`${project.name} settings | Driftline`}</title>
      <WorkspaceBar path={[{ name: project.name, to: address }, { name: 'Settings' }]} />
      <div className="mx-auto w-full max-w-3xl px-5 py-8 md:px-10 md:py-10">
        <div className="flex items-center gap-4">
          <ProjectIcon project={project} size="large" />
          <h1 className="heading min-w-0 text-2xl wrap-anywhere">{project.name}</h1>
        </div>
        {can(workspace, 'projects.manage') ? (
          <Settings workspace={workspace} project={project} />
        ) : (
          <p className="mt-3 text-muted">Your role does not let you change these settings.</p>
        )}
      </div>
    </>
  );
}

type Props = { workspace: Workspace; project: Project };

function Settings({ workspace, project }: Props) {
  const queryClient = useQueryClient();

  /** Waits for a change to be saved, then for the new list of projects. */
  async function saveAndRefresh(change: Promise<void>) {
    await change;
    await queryClient.invalidateQueries({ queryKey: queryKeys.projects(workspace.id) });
  }

  return (
    <div className="mt-8 divide-y divide-line border-y border-line">
      <SettingsSection title="Picture" about="A logo or an image. Shown on the project and in the sidebar.">
        <PictureField
          name="picture"
          picture={<ProjectIcon project={project} size="large" />}
          isSet={project.image !== null}
          fit="whole"
          onSave={(image) => saveAndRefresh(changeProjectImage(workspace.id, project.id, image))}
        />
      </SettingsSection>
      <SettingsSection title="Name" about="The address stays the same, so links keep working.">
        <NameForm
          label="Project name"
          hideLabel
          autoComplete="off"
          savedName={project.name}
          onSave={(name) => saveAndRefresh(changeProject(workspace.id, project.id, { name }))}
        />
      </SettingsSection>
      <SettingsSection title="Due date" about="The day the whole project should be finished.">
        <DueDateForm
          savedDay={project.dueOn}
          onSave={(dueOn) => saveAndRefresh(changeProject(workspace.id, project.id, { dueOn }))}
        />
      </SettingsSection>
      <SettingsSection
        title="Project manager"
        about="Can assign the tasks of this project. Members can only take a free task."
      >
        <ManagerField
          workspace={workspace}
          project={project}
          onSave={(managerId) =>
            saveAndRefresh(changeProject(workspace.id, project.id, { managerId }))
          }
        />
      </SettingsSection>
      <SettingsSection title="GitHub" about="Shows pull requests at the tasks they are about.">
        <GithubSetting workspace={workspace} project={project} />
      </SettingsSection>
      <SettingsSection
        title="Delete project"
        about="It disappears for everyone, and you cannot undo this here."
      >
        <DeleteProject workspace={workspace} project={project} />
      </SettingsSection>
    </div>
  );
}

function ManagerField({
  workspace,
  project,
  onSave,
}: Props & { onSave: (managerId: string | null) => Promise<void> }) {
  const members = useMembers(workspace.id).data ?? [];
  const save = useMutation({ mutationFn: onSave });
  return (
    <div className="flex flex-col items-start gap-3">
      <PersonMenu
        label="Project manager:"
        members={members}
        personId={save.isPending ? save.variables : project.managerId}
        isSaving={save.isPending}
        onChange={(managerId) => save.mutate(managerId)}
      />
      <FormError error={save.error} onClose={save.reset} />
    </div>
  );
}

function DeleteProject({ workspace, project }: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: () => deleteProject(workspace.id, project.id),
    onSuccess: async () => {
      // Leave first, so this page does not briefly say "not found".
      await navigate(`/w/${workspace.slug}`);
      await queryClient.invalidateQueries({ queryKey: queryKeys.projects(workspace.id) });
    },
  });

  return (
    <>
      <Button look="quiet" onClick={() => setIsOpen(true)} className="text-danger">
        Delete project
      </Button>
      <Dialog
        open={isOpen}
        onOpenChange={setIsOpen}
        title={`Delete ${project.name}?`}
        description="It disappears for everyone, and you cannot undo this here."
      >
        <div className="mt-6 flex flex-col gap-5">
          <FormError error={remove.error} />
          <div className="flex justify-end gap-2">
            <Button look="ghost" onClick={() => setIsOpen(false)}>
              Cancel
            </Button>
            <Button look="danger" isBusy={remove.isPending} onClick={() => remove.mutate()}>
              {remove.isPending ? 'Deleting…' : 'Delete project'}
            </Button>
          </div>
        </div>
      </Dialog>
    </>
  );
}
