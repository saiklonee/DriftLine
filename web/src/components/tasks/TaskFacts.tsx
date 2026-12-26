import { CalendarBlankIcon, ChatCircleIcon, HourglassMediumIcon } from '@phosphor-icons/react';
import type { Forecast, Member, Task } from '@driftline/shared';
import { cn } from '../../lib/cn';
import { formatDay, formatShortDay } from '../../lib/days';
import { lateText } from '../../lib/risk';
import { Avatar } from '../Avatar';
import { Chip } from '../ui/Chip';

type Props = {
  task: Task;
  /** The unfinished tasks it waits for. */
  blockers: Task[];
  /** Missing when the task is done. */
  forecast?: Forecast;
  assignee?: Member;
  className?: string;
};

/** The small signs on a task in the list and on the board. Nothing to say, no sign. */
export function TaskFacts({ task, blockers, forecast, assignee, className }: Props) {
  return (
    <span className={cn('flex shrink-0 items-center gap-2 text-[13px] text-muted', className)}>
      {blockers.length > 0 && (
        <span
          title={`Waits for ${blockers.map((blocker) => blocker.title).join(', ')}`}
          className="flex items-center gap-1"
        >
          <HourglassMediumIcon size={14} aria-hidden />
          <span className="sr-only">Waits for </span>
          {blockers.length}
          <span className="sr-only">{blockers.length === 1 ? ' task' : ' tasks'}</span>
        </span>
      )}
      {task.commentCount > 0 && (
        <span className="flex items-center gap-1">
          <ChatCircleIcon size={14} aria-hidden />
          {task.commentCount}
          <span className="sr-only">{task.commentCount === 1 ? ' comment' : ' comments'}</span>
        </span>
      )}
      {task.dueOn && <DueDay dueOn={task.dueOn} daysLate={forecast?.daysLate ?? 0} />}
      {assignee && (
        <span title={assignee.name} className="ml-auto">
          <Avatar name={assignee.name} image={assignee.image} className="size-6 text-[9px]" />
          <span className="sr-only">Assigned to {assignee.name}</span>
        </span>
      )}
    </span>
  );
}

/** The planned day. When the forecast says otherwise, also by how many working days. */
function DueDay({ dueOn, daysLate }: { dueOn: string; daysLate: number }) {
  if (daysLate > 0) {
    return (
      <span title={`Due ${formatDay(dueOn)}, will be ${lateText(daysLate)}`}>
        <Chip tone="late">
          <CalendarBlankIcon size={13} aria-hidden />
          <span className="sr-only">Due </span>
          {formatShortDay(dueOn)}
          <span aria-hidden className="font-semibold">
            +{daysLate}d
          </span>
          <span className="sr-only">, will be {lateText(daysLate)}</span>
        </Chip>
      </span>
    );
  }
  return (
    <span className="flex items-center gap-1" title={`Due ${formatDay(dueOn)}`}>
      <CalendarBlankIcon size={14} aria-hidden />
      <span className="sr-only">Due </span>
      {formatShortDay(dueOn)}
    </span>
  );
}
