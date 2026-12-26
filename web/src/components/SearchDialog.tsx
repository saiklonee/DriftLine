import { DesktopIcon, MoonIcon, PlusIcon, SignOutIcon, SunIcon } from '@phosphor-icons/react';
import { Command } from 'cmdk';
import { useEffect, useState, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router';
import type { Workspace } from '@driftline/shared';
import { useFoundTasks, useProjects, useWorkspaces } from '../lib/queries';
import { setTheme } from '../lib/theme';
import { ProjectIcon } from './ProjectIcon';
import { StatusIcon } from './tasks/StatusIcon';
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
  const [text, setText] = useState('');
  const openWorkspace = workspaces.find((workspace) => workspace.slug === slug);

  function change(isOpen: boolean) {
    if (!isOpen) setText('');
    onOpenChange(isOpen);
  }
  function closeAnd(action: () => void) {
    return () => {
      change(false);
      action();
    };
  }

  return (
    <Dialog
      open={open}
      onOpenChange={change}
      title="Search"
      hideTitle
      className="max-w-lg overflow-hidden p-0"
    >
      <Command label="Search" loop>
        <Command.Input
          value={text}
          onValueChange={setText}
          placeholder={openWorkspace ? 'Find a task, a project or an action' : 'Find a workspace or an action'}
          className="h-13 w-full border-b border-line bg-transparent px-4 text-base outline-none placeholder:text-muted"
        />
        <Command.List className="max-h-96 overflow-y-auto p-1.5">
          <Command.Empty className="px-3 py-8 text-center text-muted">Nothing matches.</Command.Empty>
          {openWorkspace && (
            <>
              <Tasks
                workspace={openWorkspace}
                text={text.trim()}
                onOpen={(address) => closeAnd(() => void navigate(address))()}
              />
              <Projects
                workspace={openWorkspace}
                onOpen={(address) => closeAnd(() => void navigate(address))()}
              />
            </>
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

type TasksProps = { workspace: Workspace; text: string; onOpen: (address: string) => void };

/** Tasks from every project of the workspace you are in. The API looks for them. */
function Tasks({ workspace, text, onOpen }: TasksProps) {
  // Wait until you stop typing for a moment, instead of asking after every letter.
  const [searched, setSearched] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setSearched(text), 150);
    return () => clearTimeout(timer);
  }, [text]);
  const tasks = useFoundTasks(workspace.id, searched).data ?? [];
  if (text === '' || searched === '' || tasks.length === 0) return null;
  return (
    <Command.Group heading="Tasks" className={groupStyle}>
      {tasks.map((task) => (
        <Row
          key={task.id}
          // The API chose these. With the text in it, the menu's own filter agrees.
          value={`${text} ${task.id}`}
          icon={<StatusIcon status={task.status} size={17} />}
          note={task.projectName}
          onSelect={() => onOpen(`/w/${workspace.slug}/p/${task.projectSlug}?task=${task.number}`)}
        >
          {task.title}
        </Row>
      ))}
    </Command.Group>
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

type RowProps = {
  value?: string;
  icon: ReactNode;
  /** Quiet text at the end of the row. */
  note?: string;
  onSelect: () => void;
  children: string;
};

function Row({ value, icon, note, onSelect, children }: RowProps) {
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
      {note && <span className="ml-auto max-w-[40%] truncate text-xs text-muted">{note}</span>}
    </Command.Item>
  );
}
