import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { MOST_BRIEF_CHARACTERS, type Brief } from '@driftline/shared';
import { WorkspaceBar } from '../components/WorkspaceBar';
import { Button, buttonStyle } from '../components/ui/Button';
import { DayField } from '../components/ui/DayField';
import { FormError } from '../components/ui/Messages';
import { TextArea } from '../components/ui/TextArea';
import { makePlan } from '../lib/api';
import { queryKeys } from '../lib/queries';
import { useProject, useWorkspace } from '../lib/shell';
import { useToday } from '../lib/use-today';

/** Paste a description of the work, and the AI makes a plan of it. */
export function NewPlanPage() {
  const workspace = useWorkspace();
  const project = useProject();
  const address = `/w/${workspace.slug}/p/${project.slug}`;
  return (
    <>
      <title>{`Plan ${project.name} | Driftline`}</title>
      <WorkspaceBar path={[{ name: project.name, to: address }, { name: 'Plan' }]} />
      <div className="mx-auto w-full max-w-3xl px-5 py-8 md:px-10 md:py-10">
        <h1 className="heading text-2xl wrap-anywhere">Plan {project.name}</h1>
        <p className="mt-2 leading-relaxed text-pretty text-muted">
          Paste a brief, an email or your notes. You get tasks with people, dates and what waits for
          what. You can change everything before any task is created.
        </p>
        {workspace.isAiEnabled ? (
          <BriefForm address={address} />
        ) : (
          <div className="mt-8 rounded-xl bg-hover p-4">
            <p className="leading-relaxed">
              The AI is off in this workspace. The owner can turn it on in the settings.
            </p>
            <Link
              to={`/w/${workspace.slug}/settings`}
              className={buttonStyle({ look: 'quiet', className: 'mt-3' })}
            >
              Open settings
            </Link>
          </div>
        )}
      </div>
    </>
  );
}

function BriefForm({ address }: { address: string }) {
  const workspace = useWorkspace();
  const project = useProject();
  const [brief, setBrief] = useState('');
  const [startOn, setStartOn] = useState(useToday());
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const make = useMutation({
    mutationFn: (input: Brief) => makePlan(workspace.id, project.id, input),
    onSuccess: async (suggestionId) => {
      // Refresh the list first: the plan's page looks itself up in it.
      await queryClient.invalidateQueries({ queryKey: queryKeys.suggestions(workspace.id) });
      await navigate(`${address}/plan/${suggestionId}`);
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    make.mutate({ brief, startOn });
  }

  return (
    <form onSubmit={submit} className="mt-7 flex flex-col gap-5">
      <TextArea
        label="Brief"
        placeholder="We need a website for the shop: five pages, a contact form, photos of the products. It has to be online on 14 February…"
        value={brief}
        onChange={(event) => setBrief(event.target.value)}
        readOnly={make.isPending}
        maxLength={MOST_BRIEF_CHARACTERS}
        className="max-h-[50vh] min-h-52"
      />
      <DayField
        label="First day of work"
        value={startOn}
        onChange={(event) => setStartOn(event.target.value)}
        readOnly={make.isPending}
        required
        className="w-52 max-w-full"
      />
      <FormError error={make.error} onClose={make.reset} />
      <div className="flex flex-wrap items-center gap-4">
        <Button type="submit" isBusy={make.isPending} disabled={brief.trim() === '' || !startOn}>
          {make.isPending ? 'Planning…' : 'Make a plan'}
        </Button>
        <p role="status" className="text-[13px] text-muted">
          {make.isPending && 'This can take a minute.'}
        </p>
      </div>
      <p className="text-[13px] leading-relaxed text-pretty text-muted">
        This text goes to the AI service Groq, with the names and job titles of the members, so it
        can suggest who does what.
      </p>
    </form>
  );
}
