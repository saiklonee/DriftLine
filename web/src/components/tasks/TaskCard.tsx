import { useSortable } from '@dnd-kit/react/sortable';
import { ArrowDownIcon, ArrowUpIcon, DotsThreeIcon } from '@phosphor-icons/react';
import { DropdownMenu } from 'radix-ui';
import { Link } from 'react-router';
import type { Forecast, Member, Task, TaskMove, TaskStatus } from '@driftline/shared';
import { cn } from '../../lib/cn';
import { menuItemStyle, menuStyle } from '../../lib/menu-style';
import { statuses, statusName } from '../../lib/tasks';
import { StatusIcon } from './StatusIcon';
import { TaskFacts } from './TaskFacts';

type Props = {
  task: Task;
  /** Where it is drawn now. While you drag it, that is not its saved status. */
  column: TaskStatus;
  index: number;
  blockers: Task[];
  forecast?: Forecast;
  assignee?: Member;
  /** Its neighbours, for "Move up" and "Move down". */
  above?: Task;
  aboveThat?: Task;
  below?: Task;
  onMove: (to: TaskMove) => void;
};

export function TaskCard({
  task,
  column,
  index,
  blockers,
  forecast,
  assignee,
  above,
  aboveThat,
  below,
  onMove,
}: Props) {
  const { ref, handleRef, isDragging } = useSortable({
    id: task.id,
    index,
    group: column,
    type: 'task',
    accept: 'task',
  });
  const hasFacts =
    blockers.length > 0 || task.commentCount > 0 || task.dueOn !== null || assignee !== undefined;

  return (
    <li
      ref={ref}
      className={cn(
        'raised relative flex shrink-0 list-none flex-col gap-2 rounded-xl p-3 pr-2 transition-shadow',
        isDragging && 'z-10 rotate-1 shadow-2xl',
      )}
    >
      <div className="flex items-start gap-2">
        <Link
          ref={handleRef}
          to={`?task=${task.number}`}
          // Browsers have their own way of dragging links. Ours replaces it.
          draggable={false}
          // The ::after covers the whole card, so you can grab or click it anywhere.
          className="line-clamp-3 min-w-0 flex-1 cursor-grab leading-snug wrap-anywhere select-none after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-accent"
        >
          {task.title}
        </Link>
        <DropdownMenu.Root modal={false}>
          <DropdownMenu.Trigger
            aria-label={`Move "${task.title}"`}
            className="relative z-1 -mt-1 flex size-7 shrink-0 items-center justify-center rounded-lg text-muted transition-colors hover:bg-hover hover:text-ink data-[state=open]:bg-hover"
          >
            <DotsThreeIcon size={18} weight="bold" aria-hidden />
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content align="end" sideOffset={6} collisionPadding={14} className={menuStyle}>
              <DropdownMenu.Label className="px-2.5 pt-1 pb-1.5 text-xs text-muted">
                Move to
              </DropdownMenu.Label>
              {statuses
                .filter((status) => status !== task.status)
                .map((status) => (
                  <DropdownMenu.Item
                    key={status}
                    onSelect={() => onMove({ status, afterId: null })}
                    className={menuItemStyle}
                  >
                    <StatusIcon status={status} size={17} />
                    {statusName[status]}
                  </DropdownMenu.Item>
                ))}
              <DropdownMenu.Separator className="-mx-1.5 my-1.5 h-px bg-line" />
              <DropdownMenu.Item
                disabled={!above}
                onSelect={() => onMove({ status: task.status, afterId: aboveThat?.id ?? null })}
                className={menuItemStyle}
              >
                <ArrowUpIcon size={17} className="text-muted" aria-hidden />
                Up
              </DropdownMenu.Item>
              <DropdownMenu.Item
                disabled={!below}
                onSelect={() => onMove({ status: task.status, afterId: below!.id })}
                className={menuItemStyle}
              >
                <ArrowDownIcon size={17} className="text-muted" aria-hidden />
                Down
              </DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      </div>
      <div className="flex min-h-5 items-center justify-between gap-2 pr-1">
        <span className="text-xs text-muted tabular-nums">#{task.number}</span>
        {hasFacts && (
          <TaskFacts task={task} blockers={blockers} forecast={forecast} assignee={assignee} />
        )}
      </div>
    </li>
  );
}
