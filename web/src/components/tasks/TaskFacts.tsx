import { CalendarBlankIcon, ChatCircleIcon, HourglassMediumIcon } from '@phosphor-icons/react';
import type { Member, Task } from '@driftline/shared';
import { formatDay, formatShortDay } from '../../lib/days';
import { isLate } from '../../lib/tasks';
import { Avatar } from '../Avatar';
import { Chip } from '../ui/Chip';

type Props = {
  task: Task;
  /** The unfinished tasks it waits for. */
  blockers: Task[];
  assignee?: Member;
};

/** The small signs on a task in the list and on the board. Nothing to say, no sign. */
export function TaskFacts({ task, blockers, assignee }: Props) {
  return (
    <span className="flex shrink-0 items-center gap-2 text-[13px] text-muted">
      {blockers.length > 0 && (
        <span
          title={`Waits for ${blockers.map((blocker) => blocker.title).join(', ')}`}
          className="flex items-center gap-1"
        >
          <HourglassMediumIcon size={14} aria-hidden />
          <span className="sr-only">Waits for</span>
          {blockers.length === 1 ? `#${blockers[0]!.number}` : blockers.length}
          {blockers.length > 1 && <span className="sr-only"> tasks</span>}
        </span>
      )}
      {task.commentCount > 0 && (
        <span className="flex items-center gap-1">
          <ChatCircleIcon size={14} aria-hidden />
          {task.commentCount}
          <span className="sr-only">{task.commentCount === 1 ? ' comment' : ' comments'}</span>
        </span>
      )}
      {task.dueOn && <DueDay task={task} dueOn={task.dueOn} />}
      {assignee && (
        <span title={assignee.name}>
          <Avatar name={assignee.name} image={assignee.image} className="size-6 text-[9px]" />
          <span className="sr-only">Assigned to {assignee.name}</span>
        </span>
      )}
    </span>
  );
}

function DueDay({ task, dueOn }: { task: Task; dueOn: string }) {
  if (isLate(task)) {
    return (
      <Chip tone="late">
        <CalendarBlankIcon size={13} aria-hidden />
        <span className="sr-only">Late, was due </span>
        {formatShortDay(dueOn)}
      </Chip>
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
