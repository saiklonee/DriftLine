import { Tooltip } from 'radix-ui';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { Member } from '@driftline/shared';
import { useLive } from '../lib/live';
import { useMembers, useProjects } from '../lib/queries';
import { useWorkspace } from '../lib/shell';
import { Notices } from './Notices';
import { PersonHere } from './PersonHere';
import { TopBar, type Step } from './TopBar';
import { Spinner } from './ui/Spinner';

const FACES = 4;
const NAMES = 10;

/** The top bar inside a workspace. It also shows who has it open now. */
export function WorkspaceBar({ path = [] }: { path?: Step[] }) {
  const workspace = useWorkspace();
  const { people, isReconnecting } = useLive();
  const isHere = (member: Member) => people.some((person) => person.userId === member.userId);
  // The people who are here come first. Everyone else keeps their order.
  const members = (useMembers(workspace.id).data ?? []).toSorted(
    (one, other) => Number(isHere(other)) - Number(isHere(one)),
  );
  const hereCount = members.filter(isHere).length;

  return (
    <TopBar path={[{ name: workspace.name, to: `/w/${workspace.slug}` }, ...path]}>
      <div className="flex items-center gap-2 md:-mr-2 md:gap-3">
        <p role="status" className="text-[13px] text-muted">
          {isReconnecting && (
            <span className="flex animate-fade items-center gap-1.5">
              <Spinner size={13} />
              Reconnecting…
            </span>
          )}
        </p>
        {members.length > 0 && (
          <WhoIsHere members={members} isHere={isHere}>
            <Link
              to={`/w/${workspace.slug}/members`}
              className="flex rounded-full transition hover:brightness-110"
            >
              <span aria-hidden className="flex gap-1">
                {members.slice(0, FACES).map((member) => (
                  <PersonHere key={member.userId} member={member} isHere={isHere(member)} />
                ))}
                {members.length > FACES && (
                  <span className="flex h-7 min-w-7 items-center justify-center rounded-full bg-hover px-1.5 text-[11px] font-medium text-muted">
                    +{members.length - FACES}
                  </span>
                )}
              </span>
              <span className="sr-only">
                {members.length === 1 ? '1 member' : `${members.length} members`}, {hereCount} here
                now
              </span>
            </Link>
          </WhoIsHere>
        )}
        <Notices />
      </div>
    </TopBar>
  );
}

type WhoProps = { members: Member[]; isHere: (member: Member) => boolean; children: ReactNode };

/** Names, and what each person is looking at. Opens when you point at the faces, or
    reach them with the keyboard. */
function WhoIsHere({ members, isHere, children }: WhoProps) {
  const { people } = useLive();
  const projects = useProjects(useWorkspace().id).data ?? [];
  const shown = members.slice(0, NAMES);
  const rest = members.length - shown.length;

  function placeOf(member: Member) {
    if (!isHere(member)) return 'Away';
    const projectId = people.find((person) => person.userId === member.userId)?.projectId;
    const project = projects.find((item) => item.id === projectId);
    return project ? `In ${project.name}` : 'Here now';
  }

  return (
    <Tooltip.Provider delayDuration={150}>
      <Tooltip.Root>
        <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Content
            align="end"
            sideOffset={10}
            collisionPadding={14}
            // What screen readers say, instead of the list below.
            aria-label={shown
              .map((member) => [member.name, member.jobTitle, placeOf(member)].filter(Boolean).join(', '))
              .join('. ')}
            className="floating z-50 flex max-w-72 animate-pop flex-col gap-2.5 rounded-xl p-3"
          >
            {shown.map((member) => (
              <span key={member.userId} className="flex items-center gap-2.5">
                <PersonHere member={member} isHere={isHere(member)} />
                <span className="min-w-0">
                  <span className="block truncate leading-snug">
                    {member.name}
                    {member.jobTitle && <span className="text-muted">, {member.jobTitle}</span>}
                  </span>
                  <span className="block truncate text-xs text-muted">{placeOf(member)}</span>
                </span>
              </span>
            ))}
            {rest > 0 && <span className="text-[13px] text-muted">and {rest} more</span>}
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
    </Tooltip.Provider>
  );
}
