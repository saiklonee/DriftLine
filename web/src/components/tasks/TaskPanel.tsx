import { TrashIcon, XIcon } from '@phosphor-icons/react';
import { Dialog as Radix } from 'radix-ui';
import { useState } from 'react';
import { canAssignAnyone, canChangeAssignee, type Task } from '@driftline/shared';
import { useCurrentUser, useMembers, useTasks } from '../../lib/queries';
import { useReturnFocus } from '../../lib/return-focus';
import { useProject, useWorkspace } from '../../lib/shell';
import { blockersOf, useTaskActions } from '../../lib/tasks';
import { useIsPhone } from '../../lib/use-is-phone';
import { PersonMenu } from '../PersonMenu';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { FormError, LoadError } from '../ui/Messages';
import { Comments } from './Comments';
import { EditableDay } from './EditableDay';
import { EditableText } from './EditableText';
import { PullRequests } from './PullRequests';
import { StatusMenu } from './StatusMenu';
import { TaskForecast } from './TaskForecast';
import { WaitsFor } from './WaitsFor';

type Props = {
  /** From the address: ?task=12. Null means closed. */
  number: number | null;
  onClose: () => void;
};

/** One task, next to the list or the board. On phones it fills the screen. */
export function TaskPanel({ number, onClose }: Props) {
  const isPhone = useIsPhone();
  const returnFocus = useReturnFocus();
  const tasks = useTasks(useWorkspace().id, useProject().id);
  const task = tasks.data?.find((item) => item.number === number);

  return (
    // Not modal on a big screen: you can go on using the board behind it.
    <Radix.Root open={number !== null} onOpenChange={(open) => !open && onClose()} modal={isPhone}>
      <Radix.Portal>
        <Radix.Content
          {...returnFocus}
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            returnFocus.onOpenAutoFocus();
            // The first field is the title. Focusing it would open the phone's keyboard.
            event.preventDefault();
            (event.currentTarget as HTMLElement).focus();
          }}
          // While you change a text, Escape stops that. The next one closes the panel.
          onEscapeKeyDown={(event) => {
            if (document.activeElement?.hasAttribute('data-editing')) event.preventDefault();
          }}
          // A click next to the panel closes it, like everywhere else. Two clicks do not:
          // one that only ends typing (that saves it), and one that opens another task.
          onInteractOutside={(event) => {
            const target = event.target as Element | null;
            const isTyping = document.activeElement?.hasAttribute('data-editing');
            const opensTask = target?.closest('a[href*="task="]');
            if (isTyping || opensTask) event.preventDefault();
          }}
          className="floating fixed inset-0 z-20 flex animate-panel flex-col overflow-y-auto focus:outline-none md:inset-y-4 md:right-4 md:left-auto md:w-[28rem] md:rounded-2xl"
        >
          <div className="sticky top-0 z-10 flex h-13 shrink-0 items-center gap-2 border-b border-line bg-float pr-2 pl-5">
            <Radix.Title className="text-[13px] text-muted">Task {number}</Radix.Title>
            <span className="flex-1" />
            {task && <DeleteTask task={task} onDeleted={onClose} />}
            <Button look="ghost" size="icon" onClick={onClose} aria-label="Close">
              <XIcon size={18} aria-hidden />
            </Button>
          </div>
          {tasks.isPending && (
            <div role="status" className="flex animate-pulse flex-col gap-4 p-5">
              <span className="sr-only">Loading task</span>
              <div className="h-7 w-3/4 rounded-lg bg-hover" />
              {[1, 2, 3].map((row) => (
                <div key={row} className="flex items-center gap-3">
                  <div className="h-4 w-24 rounded bg-hover" />
                  <div className="h-8 flex-1 rounded-lg bg-hover" />
                </div>
              ))}
              <div className="mt-2 h-24 rounded-xl bg-hover" />
            </div>
          )}
          {!tasks.data && tasks.isError && (
            <LoadError error={tasks.error} onRetry={() => void tasks.refetch()} />
          )}
          {tasks.data && !task && (
            <p className="p-8 text-center leading-relaxed text-pretty text-muted">
              There is no task {number} in this project. It may have been deleted.
            </p>
          )}
          {/* The key starts the fields fresh when you open another task. */}
          {task && <Details key={task.id} task={task} allTasks={tasks.data!} />}
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
}

function Details({ task, allTasks }: { task: Task; allTasks: Task[] }) {
  const workspace = useWorkspace();
  const { managerId } = useProject();
  const members = useMembers(workspace.id).data ?? [];
  const manager = members.find((member) => member.userId === managerId);
  const me = { userId: useCurrentUser().data?.id ?? '', role: workspace.role, customRole: workspace.customRole, managerId };
  const actions = useTaskActions();
  const blockers = blockersOf(task, allTasks);
  // An error is shown below the header. Nothing else has to happen with it.
  const save = (...change: Parameters<typeof actions.change>) =>
    void actions.change(...change).catch(() => {});

  return (
    <div className="flex flex-col gap-6 p-5 pb-8">
      {actions.error && <FormError error={actions.error} onClose={actions.clearError} />}
      <div className="-mx-2.5 -my-1.5">
        <EditableText
          label="Title"
          saved={task.title}
          onSave={(title) => actions.change(task, { title })}
          maxLength={200}
          isTitle
          className="heading border-transparent bg-transparent px-2.5 py-1.5 text-lg leading-snug sm:text-lg"
        />
      </div>
      <div className="flex flex-wrap gap-2">
        <StatusMenu
          status={task.status}
          onChange={(status) => actions.move(task, { status, afterId: null })}
        />
        <PersonMenu
          label="Assigned to"
          members={members}
          personId={task.assigneeId}
          isAllowed={(userId) => canChangeAssignee(me, task.assigneeId, userId)}
          onChange={(assigneeId) => save(task, { assigneeId })}
        />
      </div>
      {!canAssignAnyone(me) && (
        <p className="-mt-3 text-[13px] text-pretty text-muted">
          {manager
            ? `${manager.name} is the project manager and can assign this to others.`
            : 'Your role lets you take a free task or give up your own.'}
        </p>
      )}
      {task.status === 'done' && blockers.length > 0 && (
        <p className="-mt-3 text-[13px] text-pretty text-muted">
          This is done, although {blockers.map(({ title }) => `“${title}”`).join(', ')}{' '}
          {blockers.length === 1 ? 'is' : 'are'} not
          finished yet.
        </p>
      )}
      <div className="grid grid-cols-2 gap-3">
        <EditableDay
          label="Start date"
          saved={task.startOn}
          onSave={(startOn) => save(task, { startOn })}
        />
        <EditableDay label="Due date" saved={task.dueOn} onSave={(dueOn) => save(task, { dueOn })} />
      </div>
      {task.status !== 'done' && (
        <TaskForecast
          task={task}
          allTasks={allTasks}
          onSave={(expectedOn) => save(task, { expectedOn })}
        />
      )}
      <div>
        <h3 className="mb-1.5 font-medium">Description</h3>
        <EditableText
          label="Description"
          saved={task.description}
          onSave={(description) => actions.change(task, { description })}
          placeholder="What has to be done, and how do you know it is finished?"
          maxLength={4000}
          className="min-h-20"
        />
      </div>
      <WaitsFor
        task={task}
        allTasks={allTasks}
        isSaving={actions.isLinking}
        onAdd={(dependsOnId) => actions.link(task, dependsOnId)}
        onRemove={(dependsOnId) => actions.unlink(task, dependsOnId)}
      />
      <PullRequests taskId={task.id} />
      <Comments taskId={task.id} />
    </div>
  );
}

function DeleteTask({ task, onDeleted }: { task: Task; onDeleted: () => void }) {
  const [isAsking, setIsAsking] = useState(false);
  const { remove } = useTaskActions();
  return (
    <>
      <Button look="ghost" size="icon" onClick={() => setIsAsking(true)} aria-label="Delete task">
        <TrashIcon size={18} aria-hidden />
      </Button>
      <Dialog
        open={isAsking}
        onOpenChange={setIsAsking}
        title="Delete this task?"
        description={`"${task.title}" disappears for everyone. Tasks that wait for it will not wait any more.`}
      >
        <div className="mt-6 flex flex-col gap-3">
          <FormError error={remove.error} />
          <div className="flex justify-end gap-2">
            <Button look="ghost" onClick={() => setIsAsking(false)}>
              Cancel
            </Button>
            <Button
              look="danger"
              isBusy={remove.isPending}
              onClick={() => remove.mutate(task, { onSuccess: onDeleted })}
            >
              {remove.isPending ? 'Deleting…' : 'Delete task'}
            </Button>
          </div>
        </div>
      </Dialog>
    </>
  );
}
