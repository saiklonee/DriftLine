import { DesktopIcon, MoonIcon, PlusIcon, SignOutIcon, SunIcon } from '@phosphor-icons/react';
import { Command } from 'cmdk';
import type { ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router';
import type { Workspace } from '@driftline/shared';
import { useProjects, useWorkspaces } from '../lib/queries';
import { setTheme } from '../lib/theme';
import { ProjectIcon } from './ProjectIcon';
import { Dialog } from './ui/Dialog';
import { WorkspaceIcon } from './WorkspaceIcon';

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreate: () => void;
  onLogOut: () => void;
};

export function SearchDialog({ open, onOpenChange, onCreate, onLogOut }: Props) {
  const navigate = useNavigate();
  const { slug } = useParams();
  const workspaces = useWorkspaces().data ?? [];
  const openWorkspace = workspaces.find((workspace) => workspace.slug === slug);

  function closeAnd(action: () => void) {
    return () => {
      onOpenChange(false);
      action();
    };
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Search"
      hideTitle
      className="max-w-lg overflow-hidden p-0"
    >
      <Command label="Search" loop>
        <Command.Input
          placeholder="Find a project, a workspace or an action"
          className="h-13 w-full border-b border-line bg-transparent px-4 text-base outline-none placeholder:text-muted"
        />
        <Command.List className="max-h-96 overflow-y-auto p-1.5">
          <Command.Empty className="px-3 py-8 text-center text-muted">Nothing matches.</Command.Empty>
          {openWorkspace && (
            <Projects
              workspace={openWorkspace}
              onOpen={(address) => closeAnd(() => void navigate(address))()}
            />
          )}
          {workspaces.length > 0 && (
            <Command.Group heading="Workspaces" className={groupStyle}>
              {workspaces.map((workspace) => (
                <Row
                  key={workspace.id}
                  value={`${workspace.name} ${workspace.slug}`}
                  icon={<WorkspaceIcon workspace={workspace} />}
                  onSelect={closeAnd(() => void navigate(`/w/${workspace.slug}`))}
                >
                  {workspace.name}
                </Row>
              ))}
            </Command.Group>
          )}
          <Command.Group heading="Actions" className={groupStyle}>
            <Row icon={<PlusIcon size={17} />} onSelect={closeAnd(onCreate)}>
              New workspace
            </Row>
            <Row icon={<SunIcon size={17} />} onSelect={closeAnd(() => setTheme('light'))}>
              Use the light theme
            </Row>
            <Row icon={<MoonIcon size={17} />} onSelect={closeAnd(() => setTheme('dark'))}>
              Use the dark theme
            </Row>
            <Row icon={<DesktopIcon size={17} />} onSelect={closeAnd(() => setTheme('system'))}>
              Match the device theme
            </Row>
            <Row icon={<SignOutIcon size={17} />} onSelect={closeAnd(onLogOut)}>
              Log out
            </Row>
          </Command.Group>
        </Command.List>
      </Command>
    </Dialog>
  );
}

type ProjectsProps = { workspace: Workspace; onOpen: (address: string) => void };

/** The projects of the workspace you are in. */
function Projects({ workspace, onOpen }: ProjectsProps) {
  const projects = useProjects(workspace.id).data ?? [];
  if (projects.length === 0) return null;
  return (
    <Command.Group heading="Projects" className={groupStyle}>
      {projects.map((project) => (
        <Row
          key={project.id}
          // Two projects can have the same name, but not the same slug.
          value={`${project.name} ${project.slug}`}
          icon={<ProjectIcon project={project} />}
          onSelect={() => onOpen(`/w/${workspace.slug}/p/${project.slug}`)}
        >
          {project.name}
        </Row>
      ))}
    </Command.Group>
  );
}

const groupStyle =
  '[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:text-muted';

type RowProps = { value?: string; icon: ReactNode; onSelect: () => void; children: string };

function Row({ value, icon, onSelect, children }: RowProps) {
  return (
    <Command.Item
      value={value}
      onSelect={onSelect}
      className="flex h-10 cursor-pointer items-center gap-3 rounded-lg px-2.5 data-[selected=true]:bg-hover"
    >
      <span className="flex w-5 shrink-0 justify-center text-muted" aria-hidden>
        {icon}
      </span>
      <span className="truncate">{children}</span>
    </Command.Item>
  );
}
