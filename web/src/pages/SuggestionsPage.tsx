import { Link } from 'react-router';
import { can, type Suggestion } from '@driftline/shared';
import { SuggestionCard } from '../components/suggestions/SuggestionCard';
import { WorkspaceBar } from '../components/WorkspaceBar';
import { buttonStyle } from '../components/ui/Button';
import { LoadError } from '../components/ui/Messages';
import { useProjects, useSuggestions } from '../lib/queries';
import { useWorkspace } from '../lib/shell';
import { titleOf } from '../lib/suggestions';

/** Everything the AI and GitHub suggest in this workspace, and what became of the last ones. */
export function SuggestionsPage() {
  const workspace = useWorkspace();
  const suggestions = useSuggestions(workspace.id);
  return (
    <>
      <title>{`${workspace.name} suggestions | Driftline`}</title>
      <WorkspaceBar path={[{ name: 'Suggestions' }]} />
      <div className="mx-auto w-full max-w-3xl px-5 py-8 md:px-10 md:py-10">
        <h1 className="heading text-2xl">Suggestions</h1>
        <p className="mt-2 leading-relaxed text-pretty text-muted">
          From new chat messages, meetings, merged pull requests and connected apps. You decide what counts.
        </p>
        {suggestions.isPending && <LoadingSuggestions />}
        {!suggestions.data && suggestions.isError && (
          <LoadError error={suggestions.error} onRetry={() => void suggestions.refetch()} />
        )}
        {suggestions.data && <Lists {...suggestions.data} />}
      </div>
    </>
  );
}

type ListsProps = { pending: Suggestion[]; decided: Suggestion[]; isBehind: boolean };

function Lists({ pending, decided, isBehind }: ListsProps) {
  const workspace = useWorkspace();
  const projects = useProjects(workspace.id).data ?? [];
  const groups = projects
    .map((project) => ({
      project,
      suggestions: pending.filter((suggestion) => suggestion.projectId === project.id),
    }))
    .filter((group) => group.suggestions.length > 0);

  return (
    <>
      {isBehind && (
        <p role="status" className="mt-6 rounded-xl bg-hover p-3.5 leading-relaxed text-pretty">
          Some messages are not read yet, because the AI could not be reached or was used up for
          today. They are read the next time someone opens the project.
        </p>
      )}
      {!workspace.isAiEnabled && groups.length === 0 && <AiIsOff />}
      {workspace.isAiEnabled && groups.length === 0 && (
        <div className="mx-auto max-w-sm py-14 text-center">
          <h2 className="heading text-lg">Nothing to decide</h2>
          <p className="mt-2 leading-relaxed text-pretty text-muted">
            When someone writes in a project chat that a task takes longer, or waits for another
            one, it appears here.
          </p>
        </div>
      )}
      {groups.map(({ project, suggestions }) => (
        <section key={project.id} className="mt-8">
          <h2 className="mb-3 font-medium">{project.name}</h2>
          <ul className="flex flex-col gap-3">
            {suggestions.map((suggestion) => (
              <li key={suggestion.id}>
                <SuggestionCard suggestion={suggestion} project={project} withSource />
              </li>
            ))}
          </ul>
        </section>
      ))}
      {decided.length > 0 && (
        <section className="mt-12">
          <h2 className="mb-2 font-medium">Decided</h2>
          <ul className="divide-y divide-line border-y border-line">
            {decided.map((suggestion) => (
              <li
                key={suggestion.id}
                className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2.5"
              >
                <span className="min-w-0 wrap-anywhere">{titleOf(suggestion)}</span>
                <span className="text-[13px] text-muted">{whatHappened(suggestion)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function AiIsOff() {
  const workspace = useWorkspace();
  return (
    <div className="mx-auto max-w-sm py-14 text-center">
      <h2 className="heading text-lg">The AI is off</h2>
      <p className="mt-2 leading-relaxed text-pretty text-muted">
        It reads nothing in {workspace.name}.{' '}
        {can(workspace, 'ai.switch')
          ? 'You can turn it on in the settings, where you also see what it reads.'
          : 'The owner can turn it on in the settings.'}
      </p>
      {can(workspace, 'ai.switch') && (
        <Link
          to={`/w/${workspace.slug}/settings`}
          className={buttonStyle({ look: 'quiet', className: 'mt-5' })}
        >
          Open settings
        </Link>
      )}
    </div>
  );
}

function whatHappened({ status, decidedBy }: Suggestion) {
  switch (status) {
    case 'approved':
      return `Approved by ${decidedBy}`;
    case 'refused':
      return `Dismissed by ${decidedBy}`;
    case 'replaced':
      return 'Replaced by a newer one';
    default:
      return 'What it was about was deleted';
  }
}

function LoadingSuggestions() {
  return (
    <div role="status" className="mt-8 flex flex-col gap-3">
      <span className="sr-only">Loading suggestions</span>
      {[1, 2, 3].map((number) => (
        <div key={number} className="h-36 animate-pulse rounded-2xl bg-hover" />
      ))}
    </div>
  );
}
