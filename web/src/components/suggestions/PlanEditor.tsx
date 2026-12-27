import { CaretDownIcon, LockSimpleIcon, TrashIcon, XIcon } from '@phosphor-icons/react';
import { DropdownMenu } from 'radix-ui';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import {
  canChangeAssignee,
  forecastTasks,
  MOST_PLANNED_DAYS,
  planDates,
  toRiskTasks,
  wouldMakeCircle,
  type Forecast,
  type Member,
  type Plan,
  type PlannedDates,
  type PlannedTask,
  type Suggestion,
} from '@driftline/shared';
import { formatShortDay } from '../../lib/days';
import { menuItemStyle, menuStyle } from '../../lib/menu-style';
import { useCurrentUser, useMembers } from '../../lib/queries';
import { lateText } from '../../lib/risk';
import { useProject, useWorkspace } from '../../lib/shell';
import { countText, useDecision } from '../../lib/suggestions';
import { PersonMenu } from '../PersonMenu';
import { Button, buttonStyle } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { DayField } from '../ui/DayField';
import { FormError } from '../ui/Messages';

type Props = { suggestion: Suggestion; saved: Plan };

/** The plan as a list you can change. The dates follow at once. Nothing is saved before
    you create the tasks. */
export function PlanEditor({ suggestion, saved }: Props) {
  const [plan, setPlan] = useState(saved);
  // Kept while the field is empty or half typed, because the dates need a real day.
  const [startOn, setStartOn] = useState(saved.startOn);
  const workspace = useWorkspace();
  const project = useProject();
  const members = useMembers(workspace.id).data ?? [];
  const { role, customRole } = workspace;
  const { managerId } = project;
  const me = { userId: useCurrentUser().data?.id ?? '', role, customRole, managerId };
  const mayAssign = (userId: string | null) =>
    userId === null || canChangeAssignee(me, null, userId);

  const address = `/w/${workspace.slug}/p/${project.slug}`;
  const navigate = useNavigate();
  const { approve, refuse, isBusy, error, clearError } = useDecision(suggestion, {
    // The new tasks are on the list. A plan that is gone leaves the plan page empty.
    onApproved: () => void navigate(address),
    onRefused: () => void navigate(`${address}/plan`),
  });

  const { tasks } = plan;
  const dates = planDates(plan);
  const forecasts = forecastTasks(toRiskTasks(plan), plan.startOn);
  const lastDay = [...dates.values()].map((date) => date.dueOn).sort().at(-1);
  const hasForbidden = tasks.some((task) => !mayAssign(task.assigneeId));
  const isComplete = tasks.length > 0 && tasks.every((task) => task.title.trim() !== '');

  const setTasks = (change: (tasks: PlannedTask[]) => PlannedTask[]) =>
    setPlan((current) => ({ ...current, tasks: change(current.tasks) }));
  const changeTask = (key: string, change: Partial<PlannedTask>) =>
    setTasks((list) => list.map((task) => (task.key === key ? { ...task, ...change } : task)));
  const removeTask = (key: string) =>
    setTasks((list) =>
      list
        .filter((task) => task.key !== key)
        .map((task) => ({ ...task, waitsFor: task.waitsFor.filter((other) => other !== key) })),
    );

  return (
    <>
      <p className="mt-2 leading-relaxed text-pretty text-muted">
        Change what is not right. No task exists yet.
      </p>
      <div className="mt-6 flex flex-wrap items-end gap-x-6 gap-y-3">
        <DayField
          label="First day of work"
          value={startOn}
          onChange={({ target }) => {
            setStartOn(target.value);
            if (target.value && target.validity.valid) {
              setPlan((current) => ({ ...current, startOn: target.value }));
            }
          }}
          className="w-52 max-w-full"
        />
        {lastDay && (
          <p role="status" className="pb-2.5 text-muted">
            The last task ends on{' '}
            <strong className="font-semibold text-ink">{formatShortDay(lastDay)}</strong>
          </p>
        )}
      </div>

      <ul className="mt-6 divide-y divide-line border-y border-line">
        {tasks.map((task) => (
          <PlannedRow
            key={task.key}
            task={task}
            allTasks={tasks}
            dates={dates.get(task.key)!}
            forecast={forecasts.get(task.key)}
            members={members}
            mayAssign={mayAssign}
            onChange={(change) => changeTask(task.key, change)}
            onRemove={() => removeTask(task.key)}
          />
        ))}
      </ul>

      <div className="mt-6 flex flex-col gap-4">
        {hasForbidden && (
          <div className="rounded-xl bg-hover p-4">
            <p className="leading-relaxed text-pretty">
              Your role does not let you give tasks to others in this project. Its project manager
              or an admin can approve the plan as it is, or you leave those tasks free.
            </p>
            <Button
              look="quiet"
              className="mt-3"
              onClick={() =>
                setTasks((list) =>
                  list.map((task) => (mayAssign(task.assigneeId) ? task : { ...task, assigneeId: null })),
                )
              }
            >
              Leave them free
            </Button>
          </div>
        )}
        <FormError error={error} onClose={clearError} />
        <div className="flex flex-wrap gap-2">
          <Button
            isBusy={approve.isPending}
            disabled={!isComplete || hasForbidden || !startOn || isBusy}
            onClick={() => approve.mutate({ kind: 'plan', plan })}
          >
            {approve.isPending ? 'Creating…' : `Create ${countText(tasks.length)}`}
          </Button>
          <Button
            look="ghost"
            isBusy={refuse.isPending}
            disabled={isBusy}
            onClick={() => refuse.mutate()}
          >
            Dismiss the plan
          </Button>
        </div>
      </div>
    </>
  );
}

type RowProps = {
  task: PlannedTask;
  allTasks: PlannedTask[];
  dates: PlannedDates;
  forecast?: Forecast;
  members: Member[];
  mayAssign: (userId: string | null) => boolean;
  onChange: (change: Partial<PlannedTask>) => void;
  onRemove: () => void;
};

function PlannedRow({ task, allTasks, dates, forecast, members, mayAssign, onChange, onRemove }: RowProps) {
  const { startOn, dueOn } = dates;
  const name = task.title || 'this task';
  return (
    <li className="flex flex-col gap-2 py-3.5">
      <div className="flex items-center gap-2">
        <input
          value={task.title}
          onChange={(event) => onChange({ title: event.target.value })}
          aria-label="Title"
          maxLength={200}
          className="-ml-2.5 h-9 min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-2.5 text-base font-medium transition-colors hover:border-line focus-visible:border-accent focus-visible:bg-well focus-visible:outline-offset-0 sm:text-sm"
        />
        <span className="shrink-0 text-muted">
          {startOn === dueOn
            ? formatShortDay(dueOn)
            : `${formatShortDay(startOn)} to ${formatShortDay(dueOn)}`}
        </span>
        <Button look="ghost" size="icon" onClick={onRemove} aria-label={`Remove "${name}"`}>
          <TrashIcon size={17} aria-hidden />
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <PersonMenu
          label={`"${name}" is for`}
          members={members}
          personId={task.assigneeId}
          isAllowed={mayAssign}
          onChange={(assigneeId) => onChange({ assigneeId })}
        />
        <Days name={name} days={task.days} onChange={(days) => onChange({ days })} />
        <WaitsForMenu
          task={task}
          allTasks={allTasks}
          onChange={(waitsFor) => onChange({ waitsFor })}
        />
        {task.fixedOn && (
          <Chip tone="neutral" className="h-7 pr-1">
            <LockSimpleIcon size={13} aria-hidden />
            Fixed on {formatShortDay(task.fixedOn)}
            <button
              type="button"
              onClick={() => onChange({ fixedOn: null })}
              aria-label={`"${name}" has no fixed day`}
              className="flex size-5 items-center justify-center rounded-md transition-colors hover:bg-hover hover:text-ink"
            >
              <XIcon size={11} weight="bold" aria-hidden />
            </button>
          </Chip>
        )}
        {forecast && forecast.daysLate > 0 && (
          <Chip tone="late">Will be {lateText(forecast.daysLate)}</Chip>
        )}
      </div>
    </li>
  );
}

type DaysProps = { name: string; days: number; onChange: (days: number) => void };

function Days({ name, days, onChange }: DaysProps) {
  // Lets you empty the field and type another number.
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <label className="flex h-9 items-center gap-1.5 rounded-[10px] border border-field bg-well pr-3 transition-colors hover:border-muted has-focus-visible:border-accent">
      <span className="sr-only">Working days for {name}</span>
      <input
        type="number"
        inputMode="numeric"
        min={1}
        max={MOST_PLANNED_DAYS}
        value={draft ?? days}
        onChange={({ target }) => {
          setDraft(target.value);
          if (target.value && target.validity.valid) onChange(target.valueAsNumber);
        }}
        onBlur={() => setDraft(null)}
        className="h-full w-12 rounded-l-[10px] bg-transparent pl-3 text-base outline-none [appearance:textfield] sm:text-sm [&::-webkit-inner-spin-button]:appearance-none"
      />
      <span aria-hidden className="text-muted">
        {days === 1 ? 'day' : 'days'}
      </span>
    </label>
  );
}

type WaitsForProps = {
  task: PlannedTask;
  allTasks: PlannedTask[];
  onChange: (waitsFor: string[]) => void;
};

function WaitsForMenu({ task, allTasks, onChange }: WaitsForProps) {
  const { waitsFor } = task;
  const links = allTasks.flatMap((other) =>
    other.waitsFor.map((key) => ({ taskId: other.key, dependsOnId: key })),
  );
  const choices = allTasks.filter(
    ({ key }) =>
      waitsFor.includes(key) || !wouldMakeCircle(links, { taskId: task.key, dependsOnId: key }),
  );
  const first = allTasks.find((other) => other.key === waitsFor[0])?.title;
  const text =
    waitsFor.length === 0
      ? 'Waits for nothing'
      : `Waits for ${waitsFor.length === 1 ? first : countText(waitsFor.length)}`;
  if (choices.length === 0) return null;

  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger
        aria-label={`"${task.title}": ${text}. Change`}
        className={buttonStyle({
          look: 'ghost',
          className: 'max-w-full min-w-0 shrink px-2.5 sm:max-w-72',
        })}
      >
        <span className="truncate">{text}</span>
        <CaretDownIcon size={11} className="shrink-0" aria-hidden />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="start"
          sideOffset={8}
          collisionPadding={14}
          className={`${menuStyle} max-h-80 w-72 max-w-[calc(100vw-2rem)] overflow-y-auto`}
        >
          {choices.map(({ key, title }) => (
            <DropdownMenu.CheckboxItem
              key={key}
              checked={waitsFor.includes(key)}
              // Stays open, so you can choose several.
              onSelect={(event) => event.preventDefault()}
              onCheckedChange={(isOn) =>
                onChange(isOn ? [...waitsFor, key] : waitsFor.filter((other) => other !== key))
              }
              className={menuItemStyle}
            >
              <span className="min-w-0 flex-1 truncate">{title}</span>
              <DropdownMenu.ItemIndicator className="size-1.5 rounded-full bg-accent" />
            </DropdownMenu.CheckboxItem>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
