import { Link } from 'react-router';
import { useMembers } from '../lib/queries';
import { useWorkspace } from '../lib/shell';
import { AvatarStack } from './Avatar';
import { TopBar, type Step } from './TopBar';

/** The top bar inside a workspace. It also shows who is in it. */
export function WorkspaceBar({ path = [] }: { path?: Step[] }) {
  const workspace = useWorkspace();
  const members = useMembers(workspace.id).data ?? [];
  return (
    <TopBar path={[{ name: workspace.name, to: `/w/${workspace.slug}` }, ...path]}>
      {members.length > 0 && (
        <Link
          to={`/w/${workspace.slug}/members`}
          className="flex rounded-full transition hover:brightness-110"
        >
          <AvatarStack members={members} />
          <span className="sr-only">
            {members.length === 1 ? '1 member' : `${members.length} members`}
          </span>
        </Link>
      )}
    </TopBar>
  );
}
