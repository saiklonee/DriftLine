import { WarningIcon } from '@phosphor-icons/react';
import { Tooltip } from 'radix-ui';
import { Link } from 'react-router';
import { addDays, daysBetween, mondayFrom, type Forecast, type Task } from '@driftline/shared';
import { cn } from '../../lib/cn';
import { formatShortDay } from '../../lib/days';
import { useMembers } from '../../lib/queries';
import { lateText, reasonOf } from '../../lib/risk';
import { useWorkspace } from '../../lib/shell';
import { useShown } from '../../lib/use-shown';
import { useToday } from '../../lib/use-today';
import { Avatar } from '../Avatar';
import { Button } from '../ui/Button';

type Props = {
  tasks: Task[];
  forecasts: Map<string, Forecast>;
  projectDueOn: string | null;
};

const MOST_TICKS = 6;
/** Weekends are only drawn while a day is wide enough to see. */
const SHOW_WEEKENDS_UP_TO = 70;
/** How far a date must be from "Today" and the due date, in parts of the width. On phones
    the chart is narrow, so it needs more room there. */
const TOO_CLOSE = 0.08;
const TOO_CLOSE_ON_PHONES = 0.25;

/** Colours for the bars, in this order. Defined in index.css, for light and dark. Written
    out whole, because Tailwind only makes the classes that it finds in the code. */
const TASK_COLORS = ['bg-task-1', 'bg-task-2', 'bg-task-3', 'bg-task-4', 'bg-task-5'];
/** Every open task as a bar from its start to its finish. The names and the hidden text
    have the same facts, so nobody has to read the picture. */
export function Timeline({ tasks, forecasts, projectDueOn }: Props) {
  const today = useToday();
  const members = useMembers(useWorkspace().id).data ?? [];
  const rows = tasks
    .flatMap((task) => {
      const forecast = forecasts.get(task.id);
      return forecast ? [{ task, forecast }] : [];
    })
    .toSorted(
      (one, other) =>
        one.forecast.startOn.localeCompare(other.forecast.startOn) ||
        one.forecast.finishOn.localeCompare(other.forecast.finishOn),
    );
  const { shown, hiddenCount, showMore } = useShown(rows);

  // From the first to the last day that anything needs.
  const days = rows.flatMap(({ task, forecast }) => [
    forecast.startOn,
    forecast.finishOn,
    task.startOn ?? forecast.startOn,
    task.dueOn ?? forecast.finishOn,
  ]);
  days.push(today, projectDueOn ?? today);
  days.sort();
  const first = days[0]!;
  const length = daysBetween(first, days.at(-1)!) + 1;
  const percent = (count: number) => `${(count / length) * 100}%`;
  /** From the morning of the first day to the evening of the last one. */
  const place = (from: string, to: string) => ({
    left: percent(daysBetween(first, from)),
    width: percent(daysBetween(from, to) + 1),
  });
  // The middle of a day, where its line stands.
  const todayAt = daysBetween(first, today) + 0.5;
  const dueAt = projectDueOn ? daysBetween(first, projectDueOn) + 0.5 : null;
  /** How far the date of day `index` is from the nearest label, in parts of the width. */
  const distance = (index: number) => {
    const labels = dueAt === null ? [todayAt] : [todayAt, dueAt];
    return Math.min(...labels.map((at) => Math.abs(index + 0.5 - at) / length));
  };

  return (
    <div>
      <div className="relative">
        {/* Behind the rows, and only as wide as the bars. */}
        <div aria-hidden className={cn(columns, 'pointer-events-none absolute inset-0')}>
          <div className="relative col-start-1 md:col-start-2">
            {length <= SHOW_WEEKENDS_UP_TO &&
              saturdays(first, length).map((index) => (
                <span
                  key={index}
                  className="absolute top-9 bottom-0 bg-hover"
                  style={{ left: percent(index), width: percent(Math.min(2, length - index)) }}
                />
              ))}
            {ticks(first, length)
              .filter((index) => distance(index) > TOO_CLOSE)
              .map((index) => (
                <span
                  key={index}
                  className={cn(
                    'absolute top-2.5 text-xs whitespace-nowrap text-muted',
                    distance(index) <= TOO_CLOSE_ON_PHONES && 'max-md:hidden',
                  )}
                  style={{ left: percent(index + 0.5), transform: 'translateX(-50%)' }}
                >
                  {formatShortDay(addDays(first, index))}
                </span>
              ))}
            <Marker at={todayAt / length} className="bg-ink text-panel">
              Today
            </Marker>
            {dueAt !== null && (
              <Marker
                at={dueAt / length}
                className="border-[1.5px] border-dashed border-field bg-panel"
                line="border-dashed border-field"
              >
                {`Due ${formatShortDay(projectDueOn!)}`}
              </Marker>
            )}
          </div>
        </div>

        <Tooltip.Provider delayDuration={150}>
          <ul className="relative pt-9">
            {shown.map(({ task, forecast }, index) => {
              const assignee = members.find((member) => member.userId === task.assigneeId);
              return (
                <Row
                  key={task.id}
                  task={task}
                  forecast={forecast}
                  allTasks={tasks}
                  color={TASK_COLORS[index % TASK_COLORS.length]!}
                  assignee={assignee}
                  place={place}
                />
              );
            })}
          </ul>
        </Tooltip.Provider>
      </div>
      {hiddenCount > 0 && (
        <Button look="ghost" onClick={showMore} className="mt-2">
          Show more ({hiddenCount})
        </Button>
      )}
      <Legend />
    </div>
  );
}

// On phones the name stands above its bar.
const columns = 'grid grid-cols-1 gap-x-6 md:grid-cols-[minmax(12rem,17rem)_1fr]';

/** `at` is the place from 0 (left) to 1 (right). */
type MarkerProps = { at: number; className: string; line?: string; children: string };

/** A label at the top, with a line down through all rows. */
function Marker({ at, className, line = 'border-solid border-ink', children }: MarkerProps) {
  const left = `${at * 100}%`;
  // Near an edge the label stands on the inner side of its line, so it is not cut off.
  const side = at < 0.1 ? '-translate-x-0.5' : at > 0.9 ? '-translate-x-full' : '-translate-x-1/2';
  return (
    <>
      <span className={cn('absolute top-8 bottom-0 border-l-2', line)} style={{ left }} />
      <span
        className={cn(
          'absolute top-1.5 z-10 rounded-md px-2 py-0.5 text-xs font-semibold whitespace-nowrap',
          side,
          className,
        )}
        style={{ left }}
      >
        {children}
      </span>
    </>
  );
}

type RowProps = {
  task: Task;
  forecast: Forecast;
  allTasks: Task[];
  color: string;
  assignee: { name: string; image: string | null } | undefined;
  place: (from: string, to: string) => { left: string; width: string };
};

function Row({ task, forecast, allTasks, color, assignee, place }: RowProps) {
  const { startOn, finishOn, daysLate } = forecast;
  const plannedFrom = task.startOn ?? task.dueOn;
  const plannedTo = task.dueOn ?? task.startOn;
  const isMoved = plannedFrom !== null && plannedTo !== null && finishOn !== plannedTo;
  // The bar is striped from the day after the due date.
  const lateFrom = daysLate > 0 ? later(startOn, addDays(task.dueOn!, 1)) : null;

  return (
    <li className="border-t border-line last:border-b">
      <Tooltip.Root>
        <Tooltip.Trigger asChild>
          <Link
            to={`?task=${task.number}`}
            className={cn(
              columns,
              'items-center rounded-lg px-1 py-2.5 transition-colors hover:bg-hover max-md:gap-y-2',
            )}
          >
            <span className="min-w-0">
              <span className="flex items-center gap-2.5">
                <span aria-hidden className={cn('size-2.5 shrink-0 rounded-[3px]', color)} />
                <span className="truncate">{task.title}</span>
              </span>
              <span className="mt-1 flex items-center gap-1.5 pl-5 text-[13px] whitespace-nowrap text-muted">
                {assignee && (
                  // The photo alone, so the line fits. The name is in the hint, and is read out.
                  <span title={assignee.name} className="flex items-center">
                    <Avatar
                      name={assignee.name}
                      image={assignee.image}
                      className="size-4 text-[8px]"
                    />
                    <span className="sr-only">{assignee.name}, </span>
                  </span>
                )}
                <span>
                  Finishes{' '}
                  <span className="font-semibold text-ink">{formatShortDay(finishOn)}</span>
                </span>
                <span aria-hidden>·</span>
                <State task={task} daysLate={daysLate} />
              </span>
            </span>
            <span aria-hidden className="relative h-6">
              {isMoved && (
                <span
                  className="absolute -inset-y-1 rounded-lg border-[1.5px] border-dashed border-field"
                  style={place(plannedFrom, plannedTo)}
                />
              )}
              {lateFrom !== startOn && (
                <span
                  className={cn(
                    'absolute inset-y-0.5',
                    lateFrom ? 'rounded-l-md' : 'rounded-md',
                    color,
                  )}
                  style={place(startOn, lateFrom ? addDays(lateFrom, -1) : finishOn)}
                />
              )}
              {lateFrom && (
                <span
                  className={cn(
                    'late-stripes absolute inset-y-0.5',
                    lateFrom === startOn ? 'rounded-md' : 'rounded-r-md',
                  )}
                  style={place(lateFrom, finishOn)}
                />
              )}
            </span>
          </Link>
        </Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Content
            sideOffset={4}
            collisionPadding={14}
            className="floating z-50 max-w-72 animate-pop rounded-xl p-3 text-[13px] leading-relaxed"
          >
            <p className="font-medium">
              {formatShortDay(startOn)} to {formatShortDay(finishOn)}
              {daysLate > 0 && `, ${lateText(daysLate)}`}
            </p>
            {isMoved && (
              <p className="text-muted">
                The plan was{' '}
                {plannedFrom === plannedTo
                  ? formatShortDay(plannedTo)
                  : `${formatShortDay(plannedFrom)} to ${formatShortDay(plannedTo)}`}
                .
              </p>
            )}
            {daysLate > 0 && <p className="text-muted">{reasonOf(task, forecast, allTasks)}</p>}
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
    </li>
  );
}

function State({ task, daysLate }: { task: Task; daysLate: number }) {
  if (daysLate > 0) return <span className="text-late">{lateText(daysLate)}</span>;
  if (!task.dueOn) {
    return (
      <span className="flex items-center gap-1 text-late">
        <WarningIcon size={13} weight="fill" aria-hidden />
        No due date
      </span>
    );
  }
  return <span>On time</span>;
}

function Legend() {
  const box = 'h-3 w-5 rounded-[4px]';
  const items = [
    { name: 'After its due date', className: 'late-stripes' },
    { name: 'The old plan', className: 'border-[1.5px] border-dashed border-field' },
    { name: 'Weekend', className: 'bg-hover' },
  ];
  return (
    <ul aria-hidden className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5 text-[13px] text-muted">
      <li className="flex items-center gap-1.5">
        <span className={cn(box, 'flex overflow-hidden')}>
          {TASK_COLORS.map((color) => (
            <span key={color} className={cn('flex-1', color)} />
          ))}
        </span>
        One colour for each task
      </li>
      {items.map(({ name, className }) => (
        <li key={name} className="flex items-center gap-1.5">
          <span className={cn(box, className)} />
          {name}
        </li>
      ))}
    </ul>
  );
}

function later(one: string, other: string) {
  return one > other ? one : other;
}

/** The days with a date above them: every day, or every week, two weeks, four weeks… */
function ticks(first: string, length: number) {
  let step = 1;
  while (length / step > MOST_TICKS) step = step < 7 ? (step === 1 ? 2 : 7) : step * 2;
  // Whole weeks start on a Monday.
  const start = step < 7 ? 0 : daysBetween(first, mondayFrom(first));
  const list = [];
  for (let index = start; index < length; index += step) list.push(index);
  return list;
}

function saturdays(first: string, length: number) {
  const start = daysBetween(first, mondayFrom(first)) - 2;
  const list = [];
  for (let index = start; index < length; index += 7) if (index >= 0) list.push(index);
  return list;
}
