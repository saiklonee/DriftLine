import {
  CalendarCheckIcon,
  CaretRightIcon,
  ClockCounterClockwiseIcon,
  FilesIcon,
  GearSixIcon,
  LightbulbIcon,
  MagnifyingGlassIcon,
  PlusIcon,
  SquaresFourIcon,
  UsersIcon,
  type Icon,
} from '@phosphor-icons/react';
import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useParams } from 'react-router';
import { can, type CurrentUser, type Workspace } from '@driftline/shared';
import { cn } from '../lib/cn';
import { useProjects, useSuggestions, useWorkspaces } from '../lib/queries';
import { Logo } from './Logo';
import { ProjectIcon } from './ProjectIcon';
import { UserMenu } from './UserMenu';
import { WorkspaceIcon } from './WorkspaceIcon';

const searchKeys = navigator.userAgent.includes('Mac') ? '⌘K' : 'Ctrl K';

type Props = {
  user: CurrentUser;
  onSearch: () => void;
  onCreate: () => void;
  onProfile: () => void;
  onConnections: () => void;
  onLogOut: () => void;
};

export function Sidebar({ user, onSearch, onCreate, onProfile, onConnections, onLogOut }: Props) {
  const { slug } = useParams();
  const workspaces = useWorkspaces().data ?? [];
  // The workspace you are in is open, until you close it here.
  const [closedSlug, setClosedSlug] = useState<string | null>(null);

  return (
    <div className="flex h-full flex-col gap-1 p-3">
      <Link to="/" className="mb-3 self-start rounded-md px-2 py-1.5">
        <Logo />
      </Link>

      <button
        type="button"
        onClick={onSearch}
        className="mb-2 flex h-9 items-center gap-2.5 rounded-[10px] bg-hover px-2.5 text-muted ring-1 ring-line transition-colors ring-inset hover:text-ink"
      >
        <MagnifyingGlassIcon size={17} aria-hidden />
        Search
        <kbd className="ml-auto hidden rounded-md bg-hover px-1.5 py-0.5 font-sans text-[11px] md:block">{searchKeys}</kbd>
      </button>

      <nav className="flex min-h-0 flex-1 flex-col gap-1">
        <NavLink to="/" end className={linkStyle}>
          {({ isActive }) => (
            <>
              <SquaresFourIcon size={17} weight={isActive ? 'fill' : 'regular'} aria-hidden />
              All workspaces
              {workspaces.length > 0 && (
                <span className="ml-auto text-xs text-muted">{workspaces.length}</span>
              )}
            </>
          )}
        </NavLink>

        <div className="mt-4 mb-0.5 flex items-center justify-between pl-2.5 text-xs text-muted">
          <h2>Workspaces</h2>
          <button
            type="button"
            onClick={onCreate}
            aria-label="New workspace"
            className="flex size-7 items-center justify-center rounded-lg transition-colors hover:bg-hover hover:text-ink"
          >
            <PlusIcon size={14} aria-hidden />
          </button>
        </div>
        <ul className="-mx-1 flex flex-1 flex-col gap-0.5 overflow-y-auto p-1">
          {workspaces.map((workspace) => (
            <WorkspaceBranch
              key={workspace.id}
              workspace={workspace}
              isCurrent={workspace.slug === slug}
              isOpen={workspace.slug === slug && workspace.slug !== closedSlug}
              onOpen={() => setClosedSlug(null)}
              onClose={() => setClosedSlug(workspace.slug)}
            />
          ))}
        </ul>
      </nav>

      <UserMenu
        user={user}
        onProfile={onProfile}
        onConnections={onConnections}
        onLogOut={onLogOut}
      />
    </div>
  );
}

type BranchProps = {
  workspace: Workspace;
  /** You are on one of its pages. */
  isCurrent: boolean;
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
};

/** One workspace. Clicking another one goes there. Clicking the one you are in opens
    or closes the list of its pages. */
function WorkspaceBranch({ workspace, isCurrent, isOpen, onOpen, onClose }: BranchProps) {
  const address = `/w/${workspace.slug}`;
  const style = cn(
    'flex h-9 w-full items-center gap-2 rounded-[10px] pr-2.5 pl-1.5 text-left transition-colors hover:bg-hover hover:text-ink',
    isCurrent ? 'text-ink' : 'text-muted',
  );
  const content = (
    <>
      <CaretRightIcon
        size={11}
        className={cn('shrink-0 transition-transform duration-200', isOpen && 'rotate-90')}
        aria-hidden
      />
      <WorkspaceIcon workspace={workspace} />
      <span className="truncate">{workspace.name}</span>
    </>
  );

  if (!isCurrent) {
    return (
      <li>
        <Link to={address} onClick={onOpen} className={style}>
          {content}
        </Link>
      </li>
    );
  }
  return (
    <li>
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={isOpen ? onClose : onOpen}
        className={style}
      >
        {content}
      </button>
      {/* A grid row can move smoothly between no height and the height of its content. */}
      <div
        inert={!isOpen}
        className={cn(
          'grid transition-[grid-template-rows] duration-200 ease-out',
          isOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]',
        )}
      >
        <div className="-mr-1 min-h-0 overflow-hidden pr-1">
          <Pages workspace={workspace} address={address} />
        </div>
      </div>
    </li>
  );
}

function Pages({ workspace, address }: { workspace: Workspace; address: string }) {
  const projects = useProjects(workspace.id).data ?? [];
  const suggestionCount = useSuggestions(workspace.id).data?.pending.length ?? 0;
  const pages = useRef<HTMLDivElement>(null);
  const { pathname } = useLocation();

  // With many workspaces, the page you open can be below the visible part of the list.
  useEffect(() => {
    pages.current?.querySelector('[aria-current=page]')?.scrollIntoView({ block: 'nearest' });
  }, [pathname, projects.length]);

  return (
    <div
      ref={pages}
      className="mt-1 ml-3 flex animate-fade flex-col gap-0.5 border-l border-line py-0.5 pl-3"
    >
      <PageLink to={address} end Icon={FilesIcon} name="Projects" />
      {projects.length > 0 && (
        <ul className="flex flex-col gap-0.5 pl-4">
          {projects.map((project) => (
            <li key={project.id}>
              <NavLink to={`${address}/p/${project.slug}`} className={linkStyle}>
                <ProjectIcon project={project} />
                <span className="truncate">{project.name}</span>
              </NavLink>
            </li>
          ))}
        </ul>
      )}
      <PageLink
        to={`${address}/suggestions`}
        Icon={LightbulbIcon}
        name="Suggestions"
        count={suggestionCount}
      />
      <PageLink to={`${address}/week`} Icon={CalendarCheckIcon} name="This week" />
      <PageLink to={`${address}/members`} Icon={UsersIcon} name="Members" />
      {can(workspace, 'audit.read') && (
        <PageLink to={`${address}/audit`} Icon={ClockCounterClockwiseIcon} name="Audit log" />
      )}
      <PageLink to={`${address}/settings`} Icon={GearSixIcon} name="Settings" />
    </div>
  );
}

// `end` means: only active on exactly this address, not on the pages below it.
type PageLinkProps = { to: string; end?: boolean; Icon: Icon; name: string; count?: number };

function PageLink({ to, end, Icon, name, count = 0 }: PageLinkProps) {
  return (
    <NavLink to={to} end={end} className={linkStyle}>
      {({ isActive }) => (
        <>
          <Icon size={17} weight={isActive ? 'fill' : 'regular'} aria-hidden />
          {name}
          {count > 0 && <span className="ml-auto text-xs text-muted">{count}</span>}
        </>
      )}
    </NavLink>
  );
}

function linkStyle({ isActive }: { isActive: boolean }) {
  return cn(
    'flex h-9 items-center gap-2.5 rounded-[10px] px-2.5 transition-colors',
    isActive ? 'raised font-medium' : 'text-muted hover:bg-hover hover:text-ink',
  );
}
