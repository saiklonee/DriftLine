import { CaretLeftIcon, CaretRightIcon, CheckIcon, CopyIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import type { Project, ProjectWeek } from '@driftline/shared';
import { ProjectIcon } from '../components/ProjectIcon';
import { WorkspaceBar } from '../components/WorkspaceBar';
import { Button } from '../components/ui/Button';
import { FormError, LoadError } from '../components/ui/Messages';
import { formatShortDay } from '../lib/days';
import { useProjects, useWeek } from '../lib/queries';
import { useWorkspace } from '../lib/shell';
import { useToday } from '../lib/use-today';
import { addWeeks, factsOf, mondayOf, sumOf, weekAsText } from '../lib/week';

/** What happened in a week, in all projects, and what comes next. */
export function WeekPage() {
  const workspace = useWorkspace();
  const thisMonday = mondayOf(useToday());
  const [search, setSearch] = useSearchParams();
  const asked = search.get('from') ?? '';
  // Anything that is no day, or in the future, is this week.
  const monday =
    /^\d{4}-\d\d-\d\d$/.test(asked) && asked < thisMonday ? mondayOf(asked) : thisMonday;
  const isNow = monday === thisMonday;
  const nextMonday = addWeeks(monday, 1);

  const week = useWeek(
    workspace.id,
    new Date(`${monday}T00:00`),
    new Date(`${nextMonday}T00:00`),
  );
  const projects = useProjects(workspace.id);
  const name = isNow ? 'This week' : `Week of ${formatShortDay(monday)}`;
  const show = (from: string) => setSearch(from === thisMonday ? {} : { from });

  return (
    <>
      <title>{`${name} in ${workspace.name} | Driftline`}</title>
      <WorkspaceBar path={[{ name: 'This week' }]} />
      <div className="mx-auto w-full max-w-3xl px-5 py-8 md:px-10 md:py-10">
        <div className="flex flex-wrap items-start gap-x-2 gap-y-4">
          <div className="min-w-0 flex-1 max-sm:basis-full">
            <h1 className="heading text-2xl">{name}</h1>
            {week.data && week.data.length > 0 && (
              <p className="mt-1.5 text-muted">{sumOf(week.data)}.</p>
            )}
          </div>
          <Button
            look="ghost"
            size="icon"
            onClick={() => show(addWeeks(monday, -1))}
            aria-label="The week before"
          >
            <CaretLeftIcon size={16} aria-hidden />
          </Button>
          <Button
            look="ghost"
            size="icon"
            onClick={() => show(nextMonday)}
            disabled={isNow}
            aria-label="The week after"
          >
            <CaretRightIcon size={16} aria-hidden />
          </Button>
          {week.data && projects.data && week.data.length > 0 && (
            <CopyButton
              text={weekAsText(`${workspace.name}, ${name.toLowerCase()}`, week.data, projects.data, isNow)}
            />
          )}
        </div>
        {week.isPending && <LoadingWeek />}
        {!week.data && week.isError && (
          <LoadError error={week.error} onRetry={() => void week.refetch()} />
        )}
        {week.data?.length === 0 && (
          <div className="mx-auto max-w-sm py-16 text-center">
            <h2 className="heading text-lg">Nothing happened {isNow ? 'yet' : 'in this week'}</h2>
            <p className="mt-2 leading-relaxed text-pretty text-muted">
              Finished tasks, decisions and delays appear here by themselves. Nobody has to write a
              report.
            </p>
          </div>
        )}
        {week.data?.map((item) => {
          const project = projects.data?.find(({ id }) => id === item.projectId);
          return (
            project && (
              <ProjectSection key={project.id} project={project} week={item} isNow={isNow} />
            )
          );
        })}
      </div>
    </>
  );
}

type SectionProps = { project: Project; week: ProjectWeek; isNow: boolean };

function ProjectSection({ project, week, isNow }: SectionProps) {
  const address = `/w/${useWorkspace().slug}/p/${project.slug}`;
  const facts = factsOf(week, isNow);
  return (
    <section className="mt-9">
      <h2 className="heading text-lg">
        <Link to={address} className="flex items-center gap-2.5 underline-offset-4 hover:underline">
          <ProjectIcon project={project} />
          <span className="min-w-0 wrap-anywhere">{project.name}</span>
        </Link>
      </h2>
      <dl className="mt-3 divide-y divide-line border-y border-line">
        {facts.map(({ name, lines, moreCount }) => (
          <div key={name} className="grid gap-x-8 gap-y-1.5 py-3.5 sm:grid-cols-[7rem_1fr]">
            <dt className={name === 'Will be late' ? 'text-late' : 'text-muted'}>{name}</dt>
            <dd>
              <ul className="flex flex-col gap-2">
                {lines.map(({ text, note, to }, index) => (
                  <li key={index} className="flex flex-wrap items-baseline justify-between gap-x-4">
                    <Link
                      to={address + to}
                      className="min-w-0 wrap-anywhere underline-offset-3 hover:underline"
                    >
                      {text}
                    </Link>
                    {note && <span className="text-[13px] text-muted">{note}</span>}
                  </li>
                ))}
                {moreCount > 0 && <li className="text-muted">and {moreCount} more</li>}
              </ul>
            </dd>
          </div>
        ))}
        {facts.length === 0 && (
          <div className="py-3.5 text-muted">
            <dt className="sr-only">Added</dt>
            <dd>Only new tasks: {week.addedCount}.</dd>
          </div>
        )}
      </dl>
    </section>
  );
}

function CopyButton({ text }: { text: string }) {
  const [state, setState] = useState<'ready' | 'copied' | 'failed'>('ready');

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState('copied');
      setTimeout(() => setState('ready'), 2000);
    } catch {
      setState('failed');
    }
  }

  return (
    <>
      <Button look="quiet" onClick={() => void copy()}>
        {state === 'copied' ? <CheckIcon size={16} aria-hidden /> : <CopyIcon size={16} aria-hidden />}
        {state === 'copied' ? 'Copied' : 'Copy as text'}
      </Button>
      <span role="status" className="sr-only">
        {state === 'copied' && 'Copied'}
      </span>
      {state === 'failed' && (
        <div className="basis-full">
          <FormError
            error={new Error('Your browser did not allow it. Mark the text and copy it by hand.')}
            onClose={() => setState('ready')}
          />
        </div>
      )}
    </>
  );
}

function LoadingWeek() {
  return (
    <div role="status" className="mt-6 animate-pulse">
      <span className="sr-only">Loading this week</span>
      <div className="h-4 w-64 rounded bg-hover" />
      {[1, 2].map((number) => (
        <div key={number} className="mt-9 h-44 rounded-xl bg-hover" />
      ))}
    </div>
  );
}
