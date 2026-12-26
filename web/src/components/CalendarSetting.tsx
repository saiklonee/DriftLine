import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { Workspace } from '@driftline/shared';
import { createCalendar, deleteCalendar } from '../lib/api';
import { queryKeys, useCalendar } from '../lib/queries';
import { Button } from './ui/Button';
import { CopyField } from './ui/CopyField';
import { FormError } from './ui/Messages';

const dayFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'long' });

/** Your own link, for your own calendar. Everyone in the workspace can make one. */
export function CalendarSetting({ workspace }: { workspace: Workspace }) {
  const calendar = useCalendar(workspace.id);
  const queryClient = useQueryClient();
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: queryKeys.calendar(workspace.id) });
  const create = useMutation({
    mutationFn: () => createCalendar(workspace.id),
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: () => deleteCalendar(workspace.id),
    onSuccess: () => {
      // The link on this page does not work any more.
      create.reset();
      return refresh();
    },
  });

  if (calendar.isPending) {
    return (
      <div role="status" className="h-20 animate-pulse rounded-xl bg-hover">
        <span className="sr-only">Loading your calendar link</span>
      </div>
    );
  }
  if (!calendar.data) {
    return (
      <div className="flex flex-col items-start gap-3">
        <FormError error={calendar.error} />
        <Button look="quiet" onClick={() => void calendar.refetch()}>
          Try again
        </Button>
      </div>
    );
  }

  const { createdAt } = calendar.data;
  return (
    <div className="flex flex-col items-start gap-4">
      {create.data ? (
        <div className="flex w-full flex-col gap-3">
          <CopyField label="Your calendar link" value={create.data} />
          <p className="leading-relaxed text-pretty text-muted">
            In Google Calendar, choose <Strong>Other calendars</Strong>, then{' '}
            <Strong>From URL</Strong>. In Outlook and Apple Calendar, subscribe to a calendar. The
            calendar decides how often it looks for changes, which can take a day.
          </p>
          <p className="leading-relaxed text-pretty">
            You cannot see this link again. Whoever has it can read your tasks, so keep it to
            yourself.
          </p>
        </div>
      ) : (
        <p className="leading-relaxed text-pretty text-muted">
          {createdAt
            ? `You made a link on ${dayFormat.format(createdAt)}. If you lost it, make a new one. The old one stops working then.`
            : 'Get a secret link that Google Calendar, Outlook or Apple Calendar can read. It cannot change anything here.'}
        </p>
      )}
      <FormError error={create.error} onClose={create.reset} />
      <FormError error={remove.error} onClose={remove.reset} />
      <div className="flex flex-wrap gap-2">
        {!create.data && (
          <Button
            look={createdAt ? 'quiet' : 'primary'}
            isBusy={create.isPending}
            disabled={remove.isPending}
            onClick={() => create.mutate()}
          >
            {create.isPending ? 'Making a link…' : createdAt ? 'Make a new link' : 'Make a link'}
          </Button>
        )}
        {createdAt && (
          <Button
            look="ghost"
            isBusy={remove.isPending}
            disabled={create.isPending}
            onClick={() => remove.mutate()}
          >
            {remove.isPending ? 'Removing…' : 'Remove the link'}
          </Button>
        )}
      </div>
    </div>
  );
}

function Strong({ children }: { children: string }) {
  return <strong className="font-semibold text-ink">{children}</strong>;
}
