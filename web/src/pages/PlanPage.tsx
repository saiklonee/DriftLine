import { Link, useParams } from 'react-router';
import { PlanEditor } from '../components/suggestions/PlanEditor';
import { WorkspaceBar } from '../components/WorkspaceBar';
import { buttonStyle } from '../components/ui/Button';
import { LoadError } from '../components/ui/Messages';
import { useSuggestions } from '../lib/queries';
import { useProject, useWorkspace } from '../lib/shell';

/** One plan of the AI, to correct and approve. */
export function PlanPage() {
  const workspace = useWorkspace();
  const project = useProject();
  const { suggestionId } = useParams();
  const suggestions = useSuggestions(workspace.id);
  const { pending = [], decided = [] } = suggestions.data ?? {};
  const suggestion = [...pending, ...decided].find((item) => item.id === suggestionId);
  const address = `/w/${workspace.slug}/p/${project.slug}`;

  return (
    <>
      <title>{`Plan for ${project.name} | Driftline`}</title>
      <WorkspaceBar path={[{ name: project.name, to: address }, { name: 'Plan' }]} />
      <div className="mx-auto w-full max-w-4xl px-5 py-8 md:px-10 md:py-10">
        <h1 className="heading text-2xl wrap-anywhere">Plan for {project.name}</h1>
        {suggestions.isPending && (
          <div role="status" className="mt-6 flex animate-pulse flex-col gap-2">
            <span className="sr-only">Loading plan</span>
            <div className="mb-3 h-4 w-64 max-w-full rounded bg-hover" />
            {[1, 2, 3, 4].map((row) => (
              <div key={row} className="h-14 rounded-xl bg-hover" />
            ))}
          </div>
        )}
        {!suggestions.data && suggestions.isError && (
          <LoadError error={suggestions.error} onRetry={() => void suggestions.refetch()} />
        )}
        {suggestion?.plan && suggestion.status === 'pending' && (
          <PlanEditor key={suggestion.id} suggestion={suggestion} saved={suggestion.plan} />
        )}
        {suggestions.data && suggestion?.status !== 'pending' && (
          <div className="mt-6">
            <p className="leading-relaxed text-muted">
              {suggestion?.status === 'approved'
                ? `${suggestion.decidedBy} approved this plan. Its tasks are in the project.`
                : 'This plan is not open any more.'}
            </p>
            <Link to={address} className={buttonStyle({ look: 'quiet', className: 'mt-5' })}>
              Show the tasks
            </Link>
          </div>
        )}
      </div>
    </>
  );
}
