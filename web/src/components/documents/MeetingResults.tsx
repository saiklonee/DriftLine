import { SparkleIcon, XIcon } from '@phosphor-icons/react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { can, type Decision, type Document } from '@driftline/shared';
import { deleteDecision, readMeeting } from '../../lib/api';
import { queryKeys, useCurrentUser, useSuggestions } from '../../lib/queries';
import { useWorkspace } from '../../lib/shell';
import { useToday } from '../../lib/use-today';
import { Button } from '../ui/Button';
import { DayField } from '../ui/DayField';
import { FormError } from '../ui/Messages';
import { MeetingEditor } from './MeetingEditor';

/** What came out of a meeting: what the AI proposes now, and what was decided. */
export function MeetingResults({ document }: { document: Document }) {
  const workspace = useWorkspace();
  const suggestions = useSuggestions(workspace.id).data;
  const isOfThis = ({ documentId }: { documentId: string | null }) => documentId === document.id;
  const suggestion = suggestions?.pending.find(isOfThis);
  const wasApproved = suggestions?.decided.some(
    (item) => isOfThis(item) && item.status === 'approved',
  );

  return (
    <>
      {suggestion?.meeting && (
        <MeetingEditor key={suggestion.id} suggestion={suggestion} saved={suggestion.meeting} />
      )}
      {document.decisions.length > 0 && <Decisions decisions={document.decisions} />}
      {suggestions && !suggestion && workspace.isAiEnabled && document.body.trim() !== '' && (
        <ReadMeeting document={document} isAgain={wasApproved || document.decisions.length > 0} />
      )}
      {!workspace.isAiEnabled && (
        <p className="mt-5 leading-relaxed text-pretty text-muted">
          The AI is off in this workspace, so it cannot look for decisions and tasks here.
        </p>
      )}
    </>
  );
}

function ReadMeeting({ document, isAgain }: { document: Document; isAgain?: boolean }) {
  const workspace = useWorkspace();
  const [heldOn, setHeldOn] = useState(useToday());
  const queryClient = useQueryClient();
  const read = useMutation({
    mutationFn: () => readMeeting(workspace.id, document.id, heldOn),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.suggestions(workspace.id) }),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!read.isPending) read.mutate();
  }

  return (
    <form onSubmit={submit} className="mt-6 rounded-2xl bg-hover p-4 sm:p-5">
      <div className="flex flex-wrap items-end gap-3">
        <DayField
          label="When was this meeting?"
          value={heldOn}
          onChange={(event) => setHeldOn(event.target.value)}
          readOnly={read.isPending}
          required
          className="w-52 max-w-full"
        />
        <Button type="submit" size="normal" className="h-10" isBusy={read.isPending}>
          {!read.isPending && <SparkleIcon size={16} weight="fill" aria-hidden />}
          {read.isPending ? 'Reading…' : 'Find decisions and tasks'}
        </Button>
      </div>
      <p role="status" className="mt-3 text-[13px] leading-relaxed text-pretty text-muted">
        {read.isPending
          ? 'This can take a minute.'
          : `${isAgain ? 'This meeting was read already. Reading it again can find the same things twice. ' : ''}The text goes to the AI service Groq, with the names and job titles of the members. You check everything before it is saved.`}
      </p>
      {read.error && (
        <div className="mt-3">
          <FormError error={read.error} onClose={read.reset} />
        </div>
      )}
    </form>
  );
}

function Decisions({ decisions }: { decisions: Decision[] }) {
  return (
    <section className="mt-8">
      <h2 className="heading text-lg">Decided</h2>
      <ul className="mt-2 divide-y divide-line border-y border-line">
        {decisions.map((decision) => (
          <DecisionRow key={decision.id} decision={decision} />
        ))}
      </ul>
    </section>
  );
}

function DecisionRow({ decision }: { decision: Decision }) {
  const workspace = useWorkspace();
  const me = useCurrentUser().data;
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: () => deleteDecision(workspace.id, decision.id),
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.documents(workspace.id) }),
  });
  const mayDelete = decision.createdBy === me?.id || can(workspace, 'discussion.moderate');
  return (
    <li className="py-3">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="font-medium wrap-anywhere">{decision.text}</p>
          <p className="mt-0.5 leading-relaxed wrap-anywhere text-muted">“{decision.quote}”</p>
        </div>
        {mayDelete && (
          <Button
            look="ghost"
            size="icon"
            isBusy={remove.isPending}
            onClick={() => remove.mutate()}
            aria-label={`Delete the decision "${decision.text}"`}
            title="Delete this decision"
          >
            {!remove.isPending && <XIcon size={15} aria-hidden />}
          </Button>
        )}
      </div>
      <FormError error={remove.error} onClose={remove.reset} />
    </li>
  );
}
