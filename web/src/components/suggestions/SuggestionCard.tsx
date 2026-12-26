import { GitMergeIcon, LightbulbIcon } from '@phosphor-icons/react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { effectOf, type Project, type Suggestion, type Task } from '@driftline/shared';
import { formatShortDay } from '../../lib/days';
import { useTasks } from '../../lib/queries';
import { useWorkspace } from '../../lib/shell';
import { pullRequestName, titleOf, useDecision } from '../../lib/suggestions';
import { useToday } from '../../lib/use-today';
import { Button, buttonStyle } from '../ui/Button';
import { DayField } from '../ui/DayField';
import { FormError } from '../ui/Messages';

type Props = {
  suggestion: Suggestion;
  project: Project;
  /** The words it comes from. Not needed right below the message itself. */
  withSource?: boolean;
};

/** One suggestion, of the AI, from GitHub or from a connected app. Nothing changes until someone presses the button. */
export function SuggestionCard({ suggestion, project, withSource }: Props) {
  const workspace = useWorkspace();
  const { kind, task, source, authorName, app } = suggestion;
  const address = `/w/${workspace.slug}/p/${project.slug}`;
  return (
    <article
      aria-label={titleOf(suggestion)}
      className="raised flex w-full animate-fade gap-3 rounded-2xl p-4 max-sm:p-3.5"
    >
      {kind === 'done' ? (
        <GitMergeIcon size={18} weight="bold" className="mt-0.5 shrink-0 text-violet" aria-hidden />
      ) : (
        <LightbulbIcon size={18} weight="fill" className="mt-0.5 shrink-0 text-accent" aria-hidden />
      )}
      <div className="min-w-0 flex-1">
        {withSource && source && kind !== 'done' && (
          <blockquote className="mb-2 leading-relaxed wrap-anywhere text-muted">
            <span className="font-medium text-ink">
              {authorName}
              {app && ` through ${app}`}
              {kind === 'plan' && ' asked for a plan'}
              {kind === 'meeting' && ' let the AI read a meeting'}
            </span>
            {kind !== 'meeting' && (
              <span className="line-clamp-3">{kind === 'plan' ? source : `“${source}”`}</span>
            )}
          </blockquote>
        )}
        {task && kind === 'delay' && (
          <Delay suggestion={suggestion} task={task} address={address} />
        )}
        {task && kind === 'blocker' && (
          <Blocker suggestion={suggestion} task={task} address={address} />
        )}
        {task && kind === 'done' && (
          <Done suggestion={suggestion} task={task} address={address} />
        )}
        {(kind === 'plan' || kind === 'meeting') && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="min-w-0 font-medium wrap-anywhere">{titleOf(suggestion)}</p>
            <Link
              to={
                kind === 'plan'
                  ? `${address}/plan/${suggestion.id}`
                  : `${address}/docs/${suggestion.documentId}`
              }
              className={buttonStyle({ look: 'quiet' })}
            >
              {kind === 'plan' ? 'Look at the plan' : 'Look at the meeting'}
            </Link>
          </div>
        )}
      </div>
    </article>
  );
}

type KindProps = {
  suggestion: Suggestion;
  task: NonNullable<Suggestion['task']>;
  address: string;
};

function Delay({ suggestion, task, address }: KindProps) {
  const [day, setDay] = useState(suggestion.expectedOn!);
  const { approve, ...decision } = useDecision(suggestion);
  const { dueOn, expectedOn } = task;
  const planned = expectedOn ?? dueOn;
  return (
    <>
      <p className="leading-relaxed text-pretty">
        Move <TaskLink task={task} address={address} />
        {planned && ` from ${formatShortDay(planned)}`} to <strong className="font-semibold">{day ? formatShortDay(day) : '…'}</strong>
      </p>
      {day && <Effect suggestion={suggestion} change={{ expectedOn: day }} />}
      <Decision
        decision={decision}
        isDone={task.status === 'done'}
        approve={
          <Button
            isBusy={approve.isPending}
            disabled={!day || decision.isBusy}
            onClick={() =>
              approve.mutate({ kind: 'delay', expectedOn: day, seen: { dueOn, expectedOn } })
            }
          >
            {approve.isPending ? 'Moving…' : 'Move it'}
          </Button>
        }
      >
        <DayField
          label="Expected finish"
          hideLabel
          value={day}
          onChange={(event) => setDay(event.target.value)}
          className="w-40"
        />
      </Decision>
    </>
  );
}

function Blocker({ suggestion, task, address }: KindProps) {
  const { approve, ...decision } = useDecision(suggestion);
  const { waitsFor } = suggestion;
  return (
    <>
      <p className="leading-relaxed text-pretty">
        Let <TaskLink task={task} address={address} /> wait for{' '}
        <TaskLink task={waitsFor!} address={address} />
      </p>
      <Effect suggestion={suggestion} />
      <Decision
        decision={decision}
        isDone={task.status === 'done'}
        approve={
          <Button
            isBusy={approve.isPending}
            disabled={decision.isBusy}
            onClick={() => approve.mutate({ kind: 'blocker' })}
          >
            {approve.isPending ? 'Linking…' : 'Link them'}
          </Button>
        }
      />
    </>
  );
}

function Done({ suggestion, task, address }: KindProps) {
  const { approve, ...decision } = useDecision(suggestion);
  const pullRequest = suggestion.pullRequest!;
  return (
    <>
      <p className="leading-relaxed text-pretty">
        Is <TaskLink task={task} address={address} /> done?
      </p>
      <p className="mt-1 leading-relaxed text-pretty wrap-anywhere text-muted">
        “{suggestion.source}” was merged in{' '}
        <a
          href={pullRequest.url}
          target="_blank"
          rel="noreferrer"
          className="underline decoration-line underline-offset-4 hover:decoration-current"
        >
          {pullRequestName(pullRequest)}
        </a>
        .
      </p>
      <Decision
        decision={decision}
        isDone={task.status === 'done'}
        approve={
          <Button
            isBusy={approve.isPending}
            disabled={decision.isBusy}
            onClick={() => approve.mutate({ kind: 'done' })}
          >
            {approve.isPending ? 'Marking…' : 'Mark as done'}
          </Button>
        }
      />
    </>
  );
}

type DecisionProps = {
  decision: Omit<ReturnType<typeof useDecision>, 'approve'>;
  isDone: boolean;
  approve: ReactNode;
  /** What you can correct before you approve. */
  children?: ReactNode;
};

function Decision({ decision, isDone, approve, children }: DecisionProps) {
  const { refuse, isBusy, error, clearError } = decision;
  return (
    <div className="mt-3 flex flex-col gap-2.5">
      {isDone ? (
        <p className="text-muted">This task is done already.</p>
      ) : (
        error && <FormError error={error} onClose={clearError} />
      )}
      <div className="flex flex-wrap items-center gap-2">
        {!isDone && children}
        {!isDone && approve}
        <Button
          look="ghost"
          isBusy={refuse.isPending}
          disabled={isBusy}
          onClick={() => refuse.mutate()}
        >
          Dismiss
        </Button>
      </div>
    </div>
  );
}

const MOST_NAMED = 3;

/** What else moves, if this is approved. The same calculation as everywhere. */
function Effect({ suggestion, change }: { suggestion: Suggestion; change?: Partial<Task> }) {
  const tasks = useTasks(useWorkspace().id, suggestion.projectId).data;
  const today = useToday();
  const task = tasks?.find((other) => other.id === suggestion.task?.id);
  if (!tasks || !task || task.status === 'done') return null;

  const newLink = { waitsFor: [...task.waitsFor, suggestion.waitsFor?.id ?? ''] };
  const effect = effectOf(tasks, task.id, change ?? newLink, today);
  const { finishBefore, finishAfter } = effect;
  const moved = tasks.filter((other) => effect.movedTaskIds.includes(other.id));
  const named = moved.slice(0, MOST_NAMED).map((other) => other.title);
  if (moved.length > MOST_NAMED) named.push(`${moved.length - MOST_NAMED} more`);

  return (
    <p className="mt-1 leading-relaxed text-pretty text-muted">
      {moved.length === 0
        ? 'No other task moves.'
        : `This also moves ${new Intl.ListFormat('en').format(named)}.`}{' '}
      {finishAfter && finishAfter !== finishBefore
        ? `The project will be finished on ${formatShortDay(finishAfter)} instead of ${formatShortDay(finishBefore!)}.`
        : 'The project is finished on the same day.'}
    </p>
  );
}

function TaskLink({ task, address }: { task: { number: number; title: string }; address: string }) {
  return (
    <Link
      to={`${address}?task=${task.number}`}
      className="font-medium underline decoration-line underline-offset-4 wrap-anywhere hover:decoration-current"
    >
      {task.title}
    </Link>
  );
}
