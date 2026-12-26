import { Tooltip } from 'radix-ui';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { Member } from '@driftline/shared';
import { useMembers } from '../lib/queries';
import { useWorkspace } from '../lib/shell';
import { Avatar, AvatarStack } from './Avatar';
import { TopBar, type Step } from './TopBar';

/** The top bar inside a workspace. It also shows who is in it. */
export function WorkspaceBar({ path = [] }: { path?: Step[] }) {
  const workspace = useWorkspace();
  const members = useMembers(workspace.id).data ?? [];
  return (
    <TopBar path={[{ name: workspace.name, to: `/w/${workspace.slug}` }, ...path]}>
      {members.length > 0 && (
        <MemberNames members={members}>
          <Link
            to={`/w/${workspace.slug}/members`}
            className="flex rounded-full transition hover:brightness-110"
          >
            <AvatarStack members={members} />
            <span className="sr-only">
              {members.length === 1 ? '1 member' : `${members.length} members`}
            </span>
          </Link>
        </MemberNames>
      )}
    </TopBar>
  );
}

const SHOWN = 8;

/** Shows who the faces are when you point at them, or reach them with the keyboard. */
function MemberNames({ members, children }: { members: Member[]; children: ReactNode }) {
  const shown = members.slice(0, SHOWN);
  const rest = members.length - shown.length;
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
            aria-label={shown.map((member) => member.name).join(', ')}
            className="floating z-50 flex max-w-64 animate-pop flex-col gap-2 rounded-xl p-3"
          >
            {shown.map((member) => (
              <span key={member.userId} className="flex items-center gap-2.5">
                <Avatar name={member.name} image={member.image} className="size-6 text-[9px]" />
                <span className="truncate">{member.name}</span>
              </span>
            ))}
            {rest > 0 && <span className="text-[13px] text-muted">and {rest} more</span>}
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
    </Tooltip.Provider>
  );
}
