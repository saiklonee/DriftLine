import {
  ChatCircleIcon,
  ChatTextIcon,
  CheckCircleIcon,
  DesktopIcon,
  FileTextIcon,
  ListChecksIcon,
  MoonIcon,
  PlusIcon,
  SignOutIcon,
  SunIcon,
  type Icon,
} from '@phosphor-icons/react';
import { Command } from 'cmdk';
import { useState, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router';
import type { Found, SearchKind, Workspace } from '@driftline/shared';
import { useFoundTasks, useProjects, useSearch, useWorkspaces } from '../lib/queries';
import { setTheme } from '../lib/theme';
import { useSettled } from '../lib/use-settled';
import { ProjectIcon } from './ProjectIcon';
import { StatusIcon } from './tasks/StatusIcon';
import { Dialog } from './ui/Dialog';
import { Spinner } from './ui/Spinner';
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
          placeholder={openWorkspace ? 'Search this workspace' : 'Find a workspace or an action'}
          className="h-13 w-full border-b border-line bg-transparent px-4 text-base outline-none placeholder:text-muted"
        />
        <Command.List className="max-h-96 overflow-y-auto p-1.5">
          <Command.Empty className="px-3 py-8 text-center text-muted">Nothing matches.</Command.Empty>
          {openWorkspace && (
            <>
              <Results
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

type ResultsProps = { workspace: Workspace; text: string; onOpen: (address: string) => void };

/** What the API finds in every project of the workspace you are in. First the tasks with
    this text in the title, then everything that is about it. */
function Results({ workspace, text, onOpen }: ResultsProps) {
  const searched = useSettled(text, 200);
  const tasks = useFoundTasks(workspace.id, searched).data ?? [];
  const search = useSearch(workspace.id, searched);
  if (text === '' || searched === '') return null;

  const shown = new Set(tasks.map((task) => task.id));
  const found = (search.data?.results ?? []).filter((result) => !shown.has(result.id));
  return (
    <>
      {tasks.length > 0 && (
        <Command.Group heading="Tasks" className={groupStyle}>
          {tasks.map((task) => (
            <Row
              key={task.id}
              // The API chose these. With the text in it, the menu's own filter agrees.
              value={`${text} ${task.id}`}
              icon={<StatusIcon status={task.status} size={17} />}
              note={task.projectName}
              onSelect={() =>
                onOpen(`/w/${workspace.slug}/p/${task.projectSlug}?task=${task.number}`)
              }
            >
              {task.title}
            </Row>
          ))}
        </Command.Group>
      )}
      {search.isFetching && (
        <Command.Loading className="px-2.5 py-2 text-[13px] text-muted">
          <span className="flex items-center gap-2">
            <Spinner size={13} />
            Searching…
          </span>
        </Command.Loading>
      )}
      {found.length > 0 && (
        <Command.Group heading="About this" className={groupStyle}>
          {found.map((result) => (
            <FoundRow
              key={`${result.kind}/${result.id}`}
              value={`${text} ${result.kind} ${result.id}`}
              found={result}
              onSelect={() => onOpen(addressOf(result, workspace))}
            />
          ))}
        </Command.Group>
      )}
    </>
  );
}

const kinds: Record<SearchKind, { name: string; Icon: Icon }> = {
  task: { name: 'Task', Icon: ListChecksIcon },
  comment: { name: 'Comment', Icon: ChatTextIcon },
  message: { name: 'Chat', Icon: ChatCircleIcon },
  document: { name: 'Document', Icon: FileTextIcon },
  decision: { name: 'Decision', Icon: CheckCircleIcon },
};

/** Where the words come from. */
function addressOf({ kind, projectSlug, taskNumber, documentId }: Found, workspace: Workspace) {
  const project = `/w/${workspace.slug}/p/${projectSlug}`;
  if (taskNumber !== null) return `${project}?task=${taskNumber}`;
  return kind === 'message' ? `${project}/chat` : `${project}/docs/${documentId}`;
}

type FoundRowProps = { value: string; found: Found; onSelect: () => void };

function FoundRow({ value, found, onSelect }: FoundRowProps) {
  const { name, Icon } = kinds[found.kind];
  // A task without a description is only a title.
  const hasText = found.text !== found.title;
  return (
    <Command.Item
      value={value}
      onSelect={onSelect}
      className="flex cursor-pointer gap-3 rounded-lg px-2.5 py-2 data-[selected=true]:bg-hover"
    >
      <span className="flex h-5 w-5 shrink-0 items-center justify-center text-muted">
        <Icon size={17} aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-3">
          <span className="truncate">{found.title}</span>
          <span className="ml-auto max-w-[50%] shrink-0 truncate text-xs text-muted">
            {name} in {found.projectName}
          </span>
        </span>
        {hasText && (
          <span className="mt-0.5 line-clamp-2 text-[13px] leading-snug wrap-anywhere text-muted">
            {found.text}
          </span>
        )}
      </span>
    </Command.Item>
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
