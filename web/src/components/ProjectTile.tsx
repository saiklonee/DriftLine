import { CalendarBlankIcon } from '@phosphor-icons/react';
import type { CSSProperties } from 'react';
import { Link } from 'react-router';
import type { Project } from '@driftline/shared';
import { colorFromId } from '../lib/color-from-id';
import { formatDay } from '../lib/days';
import { lateText } from '../lib/risk';
import { ProjectIcon } from './ProjectIcon';
import { Chip } from './ui/Chip';

type Props = { project: Project; address: string; daysLate: number };

/** A project drawn as a sheet of planning paper. The corner folds further when you
    point at it. */
export function ProjectTile({ project, address, daysLate }: Props) {
  return (
    <Link
      to={address}
      // A shadow on the paper itself would be cut off together with its corner.
      className="block h-full rounded-xl drop-shadow-[0_1px_2px_rgb(0_0_0/0.14)] transition-[--fold,translate,filter] duration-200 ease-out [--fold:20px] hover:-translate-y-0.5 hover:drop-shadow-[0_6px_10px_rgb(0_0_0/0.16)] hover:[--fold:32px] focus-visible:[--fold:32px]"
      style={{ '--sheet': colorFromId(project.id) } as CSSProperties}
    >
      <div className="paper relative flex h-full min-h-44 flex-col rounded-xl p-4">
        <span
          aria-hidden
          className="absolute top-0 right-0 size-(--fold) rounded-bl-lg bg-(--sheet)"
        />
        <ProjectIcon project={project} size="large" />
        <span className="mt-auto line-clamp-2 pt-6 text-[15px] font-medium wrap-anywhere">
          {project.name}
        </span>
        <span className="mt-1.5 flex min-h-6 flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted">
          <span className="flex items-center gap-1.5">
            <CalendarBlankIcon size={15} aria-hidden />
            {project.dueOn ? `Due ${formatDay(project.dueOn)}` : 'No due date'}
          </span>
          {daysLate > 0 && <Chip tone="late">{lateText(daysLate)}</Chip>}
        </span>
        <Progress done={project.doneCount} total={project.taskCount} />
      </div>
    </Link>
  );
}

function Progress({ done, total }: { done: number; total: number }) {
  if (total === 0) return <span className="mt-2.5 text-[13px] text-muted">No tasks yet</span>;
  return (
    <span className="mt-2.5 flex items-center gap-2.5 text-[13px] text-muted">
      <span aria-hidden className="h-1 flex-1 overflow-hidden rounded-full bg-line">
        <span
          className="block h-full origin-left rounded-full bg-accent transition-transform duration-300"
          style={{ transform: `scaleX(${done / total})` }}
        />
      </span>
      {done} of {total} done
    </span>
  );
}
