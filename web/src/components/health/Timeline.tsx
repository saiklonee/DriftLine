import { Tooltip } from 'radix-ui';
import { Link } from 'react-router';
import {
  addDays,
  daysBetween,
  mondayFrom,
  type Forecast,
  type Task,
} from '@driftline/shared';
import { cn } from '../../lib/cn';
import { formatShortDay } from '../../lib/days';
import { lateText, reasonOf } from '../../lib/risk';
import { useShown } from '../../lib/use-shown';
import { useToday } from '../../lib/use-today';
import { Button } from '../ui/Button';

type Props = {
  tasks: Task[];
  forecasts: Map<string, Forecast>;
  projectDueOn: string | null;
};

const MOST_TICKS = 6;
/** Weekends are only drawn while a day is wide enough to see. */
const SHOW_WEEKENDS_UP_TO = 70;

/** Every open task as a bar from its start to its finish. The names, the last column and
    the hidden text have the same facts, so nobody has to read the picture. */
export function Timeline({ tasks, forecasts, projectDueOn }: Props) {
  const today = useToday();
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

  return (
    <div>
      <Legend hasProjectDue={projectDueOn !== null} />
      <div className="relative mt-4">
        {/* Behind the rows, and only as wide as the bars. */}
        <div aria-hidden className={cn(columns, 'pointer-events-none absolute inset-0')}>
          <div className="relative col-start-1 md:col-start-2">
            {length <= SHOW_WEEKENDS_UP_TO &&
              saturdays(first, length).map((index) => (
                <span
                  key={index}
                  className="absolute top-6 bottom-0 bg-hover"
                  style={{ left: percent(index), width: percent(Math.min(2, length - index)) }}
                />
              ))}
            {ticks(first, length).map((index) => (
              <span
                key={index}
                className="absolute inset-y-0 border-l border-line pl-1.5 text-xs whitespace-nowrap text-muted"
                style={{ left: percent(index) }}
              >
                {formatShortDay(addDays(first, index))}
              </span>
            ))}
            <span
              className="absolute top-6 bottom-0 border-l-2 border-ink"
              style={{ left: percent(daysBetween(first, today)) }}
            />
            {projectDueOn && (
              <span
                className="absolute top-6 bottom-0 border-l-2 border-dashed border-muted"
                style={{ left: percent(daysBetween(first, projectDueOn) + 1) }}
              />
            )}
          </div>
        </div>

        <Tooltip.Provider delayDuration={150}>
          <ul className="relative pt-7">
            {shown.map(({ task, forecast }) => (
              <Row key={task.id} task={task} forecast={forecast} allTasks={tasks} place={place} />
            ))}
          </ul>
        </Tooltip.Provider>
      </div>
      {hiddenCount > 0 && (
        <Button look="ghost" onClick={showMore} className="mt-2">
          Show more ({hiddenCount})
        </Button>
      )}
    </div>
  );
}

// On phones the name stands above its bar.
const columns =
  'grid grid-cols-[1fr_6.5rem] gap-x-4 md:grid-cols-[minmax(10rem,15rem)_1fr_7rem]';

type RowProps = {
  task: Task;
  forecast: Forecast;
  allTasks: Task[];
  place: (from: string, to: string) => { left: string; width: string };
};

function Row({ task, forecast, allTasks, place }: RowProps) {
  const { startOn, finishOn, daysLate } = forecast;
  const plannedFrom = task.startOn ?? task.dueOn;
  const plannedTo = task.dueOn ?? task.startOn;
  const isMoved = plannedFrom !== null && plannedTo !== null && finishOn !== plannedTo;
  // The bar changes its colour on the day after the due date.
  const lateFrom = daysLate > 0 ? later(startOn, addDays(task.dueOn!, 1)) : null;

  return (
    <li>
      <Tooltip.Root>
        <Tooltip.Trigger asChild>
          <Link
            to={`?task=${task.number}`}
            className={cn(
              columns,
              'items-center rounded-lg py-1.5 transition-colors hover:bg-hover max-md:gap-y-1 max-md:py-2.5',
            )}
          >
            <span className="flex min-w-0 items-baseline gap-2 max-md:col-span-2">
              <span className="shrink-0 text-xs text-muted tabular-nums">#{task.number}</span>
              <span className="truncate">{task.title}</span>
            </span>
            <span aria-hidden className="relative h-5">
              {isMoved && (
                <span
                  className="absolute inset-y-0 rounded-[4px] border border-dashed border-field"
                  style={place(plannedFrom, plannedTo)}
                />
              )}
              {lateFrom !== startOn && (
                <span
                  className={cn('absolute inset-y-1 bg-bar', lateFrom ? 'rounded-l-[4px]' : 'rounded-[4px]')}
                  style={place(startOn, lateFrom ? addDays(lateFrom, -1) : finishOn)}
                />
              )}
              {lateFrom && (
                <span
                  className={cn(
                    // The thin edge in the colour of the page keeps the two parts apart.
                    'absolute inset-y-1 border-panel bg-bar-late bg-clip-padding',
                    lateFrom === startOn ? 'rounded-[4px]' : 'rounded-r-[4px] border-l-2',
                  )}
                  style={place(lateFrom, finishOn)}
                />
              )}
            </span>
            <span className="flex items-baseline justify-end gap-1.5 text-[13px] whitespace-nowrap tabular-nums">
              <span className="sr-only">, will be finished on </span>
              {formatShortDay(finishOn)}
              {daysLate > 0 && (
                <>
                  <span aria-hidden className="font-semibold text-late">
                    +{daysLate}d
                  </span>
                  <span className="sr-only">, {lateText(daysLate)}</span>
                </>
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

function Legend({ hasProjectDue }: { hasProjectDue: boolean }) {
  const box = 'h-3 w-5 rounded-[4px]';
  const line = 'h-3.5 border-l-2';
  const items = [
    { name: 'In time', sign: cn(box, 'bg-bar') },
    { name: 'After its due date', sign: cn(box, 'bg-bar-late') },
    { name: 'Planned', sign: cn(box, 'border border-dashed border-field') },
    { name: 'Today', sign: cn(line, 'border-ink') },
  ];
  if (hasProjectDue) {
    items.push({ name: 'Project due', sign: cn(line, 'border-dashed border-muted') });
  }
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-[13px] text-muted">
      {items.map(({ name, sign }) => (
        <li key={name} className="flex items-center gap-1.5">
          <span aria-hidden className={sign} />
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
  // The last one needs room for its text.
  for (let index = start; index < length - step / 2; index += step) list.push(index);
  return list;
}

function saturdays(first: string, length: number) {
  const start = daysBetween(first, mondayFrom(first)) - 2;
  const list = [];
  for (let index = start; index < length; index += 7) if (index >= 0) list.push(index);
  return list;
}
