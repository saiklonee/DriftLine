import { LightbulbIcon, TrashIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { canChangeAssignee, type Meeting, type Suggestion } from '@driftline/shared';
import { useCurrentUser, useMembers } from '../../lib/queries';
import { useProject, useWorkspace } from '../../lib/shell';
import { meetingText, useDecision } from '../../lib/suggestions';
import { PersonMenu } from '../PersonMenu';
import { Button } from '../ui/Button';
import { DayField } from '../ui/DayField';
import { FormError } from '../ui/Messages';
import { TextArea } from '../ui/TextArea';

type Props = { suggestion: Suggestion; saved: Meeting };

/** What the AI found in a meeting, as two lists you can change. Nothing is saved before you
    press the button. Below each entry stand the words it comes from. */
export function MeetingEditor({ suggestion, saved }: Props) {
  const [{ decisions, tasks }, setMeeting] = useState(saved);
  const workspace = useWorkspace();
  const members = useMembers(workspace.id).data ?? [];
  const { role, customRole } = workspace;
  const { managerId } = useProject();
  const me = { userId: useCurrentUser().data?.id ?? '', role, customRole, managerId };
  const mayAssign = (userId: string | null) =>
    userId === null || canChangeAssignee(me, null, userId);
  const { approve, refuse, isBusy, error, clearError } = useDecision(suggestion);

  const count = decisions.length + tasks.length;
  const hasForbidden = tasks.some((task) => !mayAssign(task.assigneeId));
  const isComplete =
    decisions.every(({ text }) => text.trim() !== '') && tasks.every(({ title }) => title.trim() !== '');

  function changeDecision(index: number, text: string) {
    setMeeting({ tasks, decisions: decisions.with(index, { ...decisions[index]!, text }) });
  }
  function changeTask(index: number, change: Partial<Meeting['tasks'][number]>) {
    setMeeting({ decisions, tasks: tasks.with(index, { ...tasks[index]!, ...change }) });
  }

  return (
    <section
      aria-label="What the AI found"
      className="raised mt-6 animate-fade rounded-2xl p-4 sm:p-5"
    >
      <h2 className="heading flex items-center gap-2.5 text-lg">
        <LightbulbIcon size={19} weight="fill" className="shrink-0 text-accent" aria-hidden />
        Found in this meeting
      </h2>
      <p className="mt-1 leading-relaxed text-pretty text-muted">
        Change what is not right, and remove what does not count. Nothing is saved yet.
      </p>

      {decisions.length > 0 && (
        <>
          <h3 className="mt-5 text-[13px] text-muted">Decisions</h3>
          <ul className="mt-1 divide-y divide-line border-y border-line">
            {decisions.map(({ text, quote }, index) => (
              <li key={index} className="py-3">
                <div className="flex items-start gap-2">
                  <TextArea
                    label="Decision"
                    value={text}
                    onChange={(event) => changeDecision(index, event.target.value)}
                    maxLength={500}
                    className="min-w-0 flex-1"
                  />
                  <Remove
                    name={text}
                    onClick={() => setMeeting({ tasks, decisions: decisions.toSpliced(index, 1) })}
                  />
                </div>
                <Quote>{quote}</Quote>
              </li>
            ))}
          </ul>
        </>
      )}

      {tasks.length > 0 && (
        <>
          <h3 className="mt-5 text-[13px] text-muted">Tasks</h3>
          <ul className="mt-1 divide-y divide-line border-y border-line">
            {tasks.map(({ title, quote, assigneeId, dueOn }, index) => (
              <li key={index} className="py-3">
                <div className="flex items-start gap-2">
                  <TextArea
                    label="Title"
                    value={title}
                    onChange={(event) => changeTask(index, { title: event.target.value })}
                    maxLength={200}
                    className="min-w-0 flex-1"
                  />
                  <Remove
                    name={title}
                    onClick={() => setMeeting({ decisions, tasks: tasks.toSpliced(index, 1) })}
                  />
                </div>
                <Quote>{quote}</Quote>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <PersonMenu
                    label={`"${title}" is for`}
                    members={members}
                    personId={assigneeId}
                    isAllowed={mayAssign}
                    onChange={(userId) => changeTask(index, { assigneeId: userId })}
                  />
                  <DayField
                    label={`"${title}" is due on`}
                    hideLabel
                    value={dueOn ?? ''}
                    onChange={(event) => changeTask(index, { dueOn: event.target.value || null })}
                    className="w-40"
                  />
                </div>
              </li>
            ))}
          </ul>
        </>
      )}

      <div className="mt-5 flex flex-col gap-3">
        {hasForbidden && (
          <p className="leading-relaxed text-pretty text-muted">
            Your role does not let you give tasks to others in this project. Choose “Nobody” for
            them, or ask its project manager or an admin to approve this.
          </p>
        )}
        <FormError error={error} onClose={clearError} />
        <div className="flex flex-wrap gap-2">
          <Button
            isBusy={approve.isPending}
            disabled={count === 0 || !isComplete || hasForbidden || isBusy}
            onClick={() => approve.mutate({ kind: 'meeting', meeting: { decisions, tasks } })}
          >
            {approve.isPending
              ? 'Saving…'
              : `Save ${count === 0 ? 'nothing' : meetingText({ decisions, tasks })}`}
          </Button>
          <Button
            look="ghost"
            isBusy={refuse.isPending}
            disabled={isBusy}
            onClick={() => refuse.mutate()}
          >
            Dismiss all
          </Button>
        </div>
      </div>
    </section>
  );
}

function Quote({ children }: { children: string }) {
  return (
    <p className="mt-1.5 text-[13px] leading-relaxed wrap-anywhere text-muted">“{children}”</p>
  );
}

function Remove({ name, onClick }: { name: string; onClick: () => void }) {
  return (
    <Button look="ghost" size="icon" onClick={onClick} aria-label={`Remove "${name}"`}>
      <TrashIcon size={17} aria-hidden />
    </Button>
  );
}
