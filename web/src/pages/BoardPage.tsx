import { CollisionPriority } from '@dnd-kit/abstract';
import {
  Accessibility,
  KeyboardSensor,
  PointerActivationConstraints,
  PointerSensor,
} from '@dnd-kit/dom';
import { move as moveItem } from '@dnd-kit/helpers';
import { DragDropProvider, useDroppable } from '@dnd-kit/react';
import { useMemo, useState } from 'react';
import type { Member, Task, TaskStatus } from '@driftline/shared';
import { AddTask } from '../components/tasks/AddTask';
import { StatusIcon } from '../components/tasks/StatusIcon';
import { TaskCard } from '../components/tasks/TaskCard';
import { Button } from '../components/ui/Button';
import { FormError, LoadError } from '../components/ui/Messages';
import { cn } from '../lib/cn';
import { useMembers, useTasks } from '../lib/queries';
import { useForecasts } from '../lib/risk';
import { useProject, useWorkspace } from '../lib/shell';
import { blockersOf, statuses, statusName, useTaskActions } from '../lib/tasks';
import { STEP } from '../lib/use-shown';

type Announcements = NonNullable<
  NonNullable<ConstructorParameters<typeof Accessibility>[1]>['announcements']
>;

/** The ids of the cards you can see in each column, from top to bottom. */
type Columns = Record<TaskStatus, string[]>;

export function BoardPage() {
  const tasks = useTasks(useWorkspace().id, useProject().id);
  if (tasks.isPending) return <LoadingBoard />;
  if (!tasks.data) return <LoadError error={tasks.error} onRetry={() => void tasks.refetch()} />;
  return <Board tasks={tasks.data} />;
}

function Board({ tasks }: { tasks: Task[] }) {
  const { move, error, clearError } = useTaskActions();
  // Only while a card is in the air: the order as it would be if you dropped it now.
  // A teammate's change waits until then, so nothing jumps away under your finger.
  const [dragged, setDragged] = useState<Columns | null>(null);
  // A long column starts with its first cards. Dropping a card below them puts it right
  // after the last one you see, not at the end of the hidden ones.
  const [limits, setLimits] = useState({ todo: STEP, in_progress: STEP, done: STEP });
  const saved = toColumns(tasks, limits);
  const columns = dragged ?? saved;
  const byId = useMemo(() => new Map(tasks.map((task) => [task.id, task])), [tasks]);
  const forecasts = useForecasts(tasks);

  function drop(id: string) {
    const task = byId.get(id);
    const status = statuses.find((column) => columns[column].includes(id));
    if (!task || !status) return;
    const afterId = columns[status][columns[status].indexOf(id) - 1] ?? null;
    const isSamePlace =
      task.status === status && saved[status].indexOf(id) === columns[status].indexOf(id);
    if (!isSamePlace) move(task, { status, afterId });
  }

  // What a screen reader says while a card moves.
  const nameOf = (id: unknown) => `"${byId.get(String(id))?.title ?? 'the task'}"`;
  const placeOf = (id: unknown) => {
    const status = statuses.find((column) => columns[column].includes(String(id))) ?? 'todo';
    return `${statusName[status]}, place ${columns[status].indexOf(String(id)) + 1}`;
  };
  const announcements: Announcements = {
    dragstart: ({ operation }) => `Picked up ${nameOf(operation.source?.id)}.`,
    dragover: ({ operation }) => placeOf(operation.source?.id),
    dragend: ({ operation, canceled }) =>
      canceled
        ? 'Cancelled. The task is back where it was.'
        : `Dropped ${nameOf(operation.source?.id)} in ${placeOf(operation.source?.id)}.`,
  };

  return (
    <DragDropProvider
      sensors={[
        // A click opens a card, so a drag needs more than a click: a mouse has to move a bit,
        // and a finger has to stay for a moment, because moving it at once means scrolling.
        PointerSensor.configure({
          activationConstraints: ({ pointerType }) => [
            pointerType === 'touch'
              ? new PointerActivationConstraints.Delay({ value: 250, tolerance: 5 })
              : new PointerActivationConstraints.Distance({ value: 5 }),
          ],
        }),
        // Enter opens a card, as on every link. Space picks it up.
        KeyboardSensor.configure({
          keyboardCodes: {
            start: ['Space'],
            end: ['Space', 'Enter'],
            cancel: ['Escape'],
            up: ['ArrowUp'],
            down: ['ArrowDown'],
            left: ['ArrowLeft'],
            right: ['ArrowRight'],
          },
        }),
      ]}
      plugins={(defaults) => [
        ...defaults,
        Accessibility.configure({
          screenReaderInstructions: {
            draggable:
              'Press Enter to open the task. Press Space to pick it up, the arrow keys to move it, Space again to drop it, or Escape to cancel.',
          },
          announcements,
        }),
      ]}
      onDragStart={() => setDragged(saved)}
      onDragOver={(event) => setDragged((current) => current && moveItem(current, event))}
      onDragEnd={({ canceled, operation }) => {
        if (!canceled && operation.source) drop(String(operation.source.id));
        setDragged(null);
      }}
    >
      {error && (
        <div className="mt-4">
          <FormError error={error} onClose={clearError} />
        </div>
      )}
      {/* On phones one column fills the screen, and you swipe to the next. */}
      <div className="-mx-5 mt-5 flex min-h-0 flex-1 snap-x snap-proximity gap-3 overflow-x-auto px-5 pb-5 md:mx-0 md:gap-4 md:px-0 md:pb-6">
        {statuses.map((status) => (
          <Column
            key={status}
            status={status}
            tasks={columns[status].flatMap((id) => byId.get(id) ?? [])}
            hiddenCount={
              tasks.filter((task) => task.status === status).length - saved[status].length
            }
            onShowMore={() => setLimits({ ...limits, [status]: limits[status] + STEP })}
            allTasks={tasks}
            forecasts={forecasts}
            onMove={move}
          />
        ))}
      </div>
    </DragDropProvider>
  );
}

type ColumnProps = {
  status: TaskStatus;
  tasks: Task[];
  hiddenCount: number;
  onShowMore: () => void;
  allTasks: Task[];
  forecasts: ReturnType<typeof useForecasts>;
  onMove: ReturnType<typeof useTaskActions>['move'];
};

function Column({
  status,
  tasks,
  hiddenCount,
  onShowMore,
  allTasks,
  forecasts,
  onMove,
}: ColumnProps) {
  // The column itself is a target too, or you could not drop on an empty one. A card
  // under the pointer comes first.
  const { ref, isDropTarget } = useDroppable({
    id: status,
    type: 'column',
    accept: 'task',
    collisionPriority: CollisionPriority.Low,
  });
  const members = useMembers(useWorkspace().id).data;
  const byId = useMemo(
    () => new Map<string | null, Member>(members?.map((member) => [member.userId, member])),
    [members],
  );

  return (
    <section
      aria-label={statusName[status]}
      className="flex w-[86%] shrink-0 snap-center flex-col rounded-2xl bg-hover ring-1 ring-line ring-inset sm:w-72 md:w-auto md:min-w-60 md:flex-1"
    >
      <h2 className="flex h-11 shrink-0 items-center gap-2 px-3.5 text-[13px] font-medium">
        <StatusIcon status={status} size={16} />
        {statusName[status]}
        <span className="font-normal text-muted">{tasks.length + hiddenCount}</span>
      </h2>
      <ul
        ref={ref}
        className={cn(
          'mx-1.5 flex min-h-24 flex-1 flex-col gap-2 overflow-y-auto rounded-xl px-1 py-1 transition-colors',
          isDropTarget && 'bg-hover',
        )}
      >
        {tasks.map((task, index) => (
          <TaskCard
            key={task.id}
            task={task}
            column={status}
            index={index}
            blockers={blockersOf(task, allTasks)}
            forecast={forecasts.get(task.id)}
            assignee={byId.get(task.assigneeId)}
            above={tasks[index - 1]}
            aboveThat={tasks[index - 2]}
            below={tasks[index + 1]}
            onMove={(to) => onMove(task, to)}
          />
        ))}
        {tasks.length === 0 && (
          <li className="px-3 py-6 text-center text-[13px] text-muted">
            {status === 'done' ? 'Finished tasks land here.' : 'Drop a task here, or add one.'}
          </li>
        )}
        {hiddenCount > 0 && (
          <li>
            <Button look="ghost" onClick={onShowMore} className="w-full">
              Show more ({hiddenCount})
            </Button>
          </li>
        )}
      </ul>
      <AddTask status={status} isCompact className="p-2.5" />
    </section>
  );
}

function toColumns(tasks: Task[], limits: Record<TaskStatus, number>): Columns {
  const inColumn = (status: TaskStatus) =>
    tasks
      .filter((task) => task.status === status)
      .slice(0, limits[status])
      .map((task) => task.id);
  return { todo: inColumn('todo'), in_progress: inColumn('in_progress'), done: inColumn('done') };
}

function LoadingBoard() {
  return (
    <div role="status" className="mt-5 flex min-h-0 flex-1 gap-4 pb-6">
      <span className="sr-only">Loading the board</span>
      {statuses.map((status) => (
        <div key={status} className="flex-1 animate-pulse rounded-2xl bg-hover max-md:not-first:hidden" />
      ))}
    </div>
  );
}
