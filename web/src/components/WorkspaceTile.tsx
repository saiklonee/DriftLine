import { useRef } from 'react';
import { Link } from 'react-router';
import type { Workspace } from '@driftline/shared';
import { colorFromId } from '../lib/color-from-id';
import { gsap, motionAllowed, useGSAP } from '../lib/gsap';
import { Folder } from './Folder';
import { roleName } from '../lib/roles';
import { RoleLabel } from './RoleChip';

type Props = { workspace: Workspace; isNew: boolean };

export function WorkspaceTile({ workspace, isNew }: Props) {
  const tile = useRef<HTMLAnchorElement>(null);
  const opening = useRef<gsap.core.Timeline>(null);

  useGSAP(
    () => {
      gsap.matchMedia().add(motionAllowed, () => {
        // Hovering plays this, and leaving plays it backwards from wherever it is.
        opening.current = gsap
          .timeline({ paused: true, defaults: { duration: 0.32, ease: 'power2.out' } })
          .to('[data-folder-front]', {
            rotateX: -24,
            transformPerspective: 700,
            transformOrigin: '50% 100%',
          })
          .to('[data-folder-sheet]', { y: -12, stagger: 0.05 }, 0);

        // A workspace you just created drops into the list.
        if (isNew) {
          gsap
            .timeline()
            .from('[data-folder]', { y: -28, scale: 0.85, autoAlpha: 0, duration: 0.5, ease: 'back.out(1.6)' })
            .from('[data-folder-sheet]', { yPercent: 45, duration: 0.45, stagger: 0.08, ease: 'power3.out' }, 0.25);
        }
      });
    },
    { scope: tile },
  );

  const open = () => void opening.current?.play();
  const close = () => void opening.current?.reverse();

  return (
    <Link
      ref={tile}
      to={`/w/${workspace.slug}`}
      onMouseEnter={open}
      onMouseLeave={close}
      onFocus={open}
      onBlur={close}
      className="flex h-full flex-col rounded-2xl p-5 pt-6 transition-colors hover:bg-hover"
    >
      <div className="mx-auto w-full max-w-48">
        <Folder
          name={workspace.name}
          color={colorFromId(workspace.id)}
          logo={workspace.logo}
          badge={<RoleLabel access={workspace} />}
        />
      </div>
      <span className="mt-4 line-clamp-2 text-center text-[15px] font-medium wrap-anywhere">
        {workspace.name}
      </span>
      {/* The folder is hidden from screen readers, so say the role here too. */}
      <span className="sr-only">, your role: {roleName(workspace)}</span>
    </Link>
  );
}
