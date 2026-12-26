import type { Workspace } from '@driftline/shared';
import { colorFromId } from '../lib/color-from-id';
import { FolderIcon } from './Folder';
import { LogoTile } from './LogoTile';

type Props = { workspace: Workspace; size?: 'small' | 'large' };

/** The workspace's logo, or its coloured folder when it has none. */
export function WorkspaceIcon({ workspace, size = 'small' }: Props) {
  const isLarge = size === 'large';
  if (workspace.logo) {
    return (
      <LogoTile
        logo={workspace.logo}
        className={isLarge ? 'size-12 rounded-xl' : 'size-4.5 rounded-[5px]'}
      />
    );
  }
  return (
    <FolderIcon
      color={colorFromId(workspace.id)}
      className={isLarge ? 'h-10 w-12.5 shrink-0' : undefined}
    />
  );
}
