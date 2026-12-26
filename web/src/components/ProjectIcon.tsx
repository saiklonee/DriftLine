import type { CSSProperties } from 'react';
import type { Project } from '@driftline/shared';
import { cn } from '../lib/cn';
import { colorFromId } from '../lib/color-from-id';
import { LogoTile } from './LogoTile';

type Props = { project: Project; size?: 'small' | 'large' };

/** The project's picture, or a coloured sheet of paper when it has none.
    Decoration only: the name is always next to it. */
export function ProjectIcon({ project, size = 'small' }: Props) {
  const isLarge = size === 'large';
  if (project.image) {
    return (
      <LogoTile
        logo={project.image}
        className={isLarge ? 'size-12 rounded-xl' : 'size-4.5 rounded-[5px]'}
      />
    );
  }
  return (
    <span
      aria-hidden
      className={cn('relative flex shrink-0 justify-center', isLarge ? 'h-12 w-10.5' : 'h-4 w-4.5')}
      style={{ '--sheet': colorFromId(project.id) } as CSSProperties}
    >
      <svg viewBox="0 0 14 16" className="h-full">
        <path
          d="M2.5 0H9l5 5v8.5A2.5 2.5 0 0 1 11.5 16h-9A2.5 2.5 0 0 1 0 13.5v-11A2.5 2.5 0 0 1 2.5 0z"
          className="fill-(--sheet)"
        />
        <path d="M9 0l5 5h-3.5A1.5 1.5 0 0 1 9 3.5z" className="fill-white/50" />
      </svg>
      {isLarge && (
        <span className="heading absolute bottom-2 left-2.5 text-xl leading-none text-white uppercase">
          {project.name.charAt(0)}
        </span>
      )}
    </span>
  );
}
