import { PlusIcon, XIcon } from '@phosphor-icons/react';
import { Command } from 'cmdk';
import { Popover } from 'radix-ui';
import { useState } from 'react';
import { Link } from 'react-router';
import { wouldMakeCircle, type Task } from '@driftline/shared';
import { cn } from '../../lib/cn';
import { buttonStyle } from '../ui/Button';
import { StatusIcon } from './StatusIcon';

type Props = {
  task: Task;
  allTasks: Task[];
  isSaving: boolean;
  onAdd: (dependsOnId: string) => void;
  onRemove: (dependsOnId: string) => void;
};

/** What has to be finished before this task, and what is held up by it. */
export function WaitsFor({ task, allTasks, isSaving, onAdd, onRemove }: Props) {
  const waitsFor = allTasks.filter((other) => task.waitsFor.includes(other.id));
  const holdsUp = allTasks.filter((other) => other.waitsFor.includes(task.id));
  return (
    <div className="flex flex-col gap-5">
      <section>
        <h3 className="font-medium">Waits for</h3>
        {waitsFor.length > 0 && (
          <ul className="mt-2 flex flex-col gap-1">
            {waitsFor.map((other) => (
              <LinkedTask key={other.id} task={other} onRemove={() => onRemove(other.id)} />
            ))}
          </ul>
        )}
        <TaskPicker task={task} allTasks={allTasks} isSaving={isSaving} onPick={onAdd} />
      </section>
      {holdsUp.length > 0 && (
        <section>
          <h3 className="font-medium">Holds up</h3>
          <ul className="mt-2 flex flex-col gap-1">
            {holdsUp.map((other) => (
              <LinkedTask key={other.id} task={other} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function LinkedTask({ task, onRemove }: { task: Task; onRemove?: () => void }) {
  return (
    <li className="flex min-h-9 items-center rounded-lg bg-hover">
      <Link
        to={`?task=${task.number}`}
        className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2.5 py-2 hover:text-accent"
      >
        <StatusIcon status={task.status} size={16} />
        <span className="text-xs text-muted tabular-nums">#{task.number}</span>
        <span className={cn('truncate', task.status === 'done' && 'text-muted')}>{task.title}</span>
      </Link>
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Do not wait for "${task.title}" any more`}
          className="mr-1 flex size-7 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-hover hover:text-ink"
        >
          <XIcon size={13} weight="bold" aria-hidden />
        </button>
      )}
    </li>
  );
}

const MOST_SHOWN = 30;

type PickerProps = Pick<Props, 'task' | 'allTasks' | 'isSaving'> & { onPick: (id: string) => void };

function TaskPicker({ task, allTasks, isSaving, onPick }: PickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [text, setText] = useState('');
  return (
    // `modal` lets you scroll this list on phones, where the panel blocks all scrolling
    // outside itself.
    <Popover.Root open={isOpen} onOpenChange={setIsOpen} modal>
      <Popover.Trigger
        disabled={isSaving}
        className={buttonStyle({ look: 'ghost', className: 'mt-1.5 -ml-2 px-2' })}
      >
        <PlusIcon size={15} aria-hidden />
        Add a task it waits for
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          aria-label="Choose a task"
          align="start"
          sideOffset={6}
          collisionPadding={14}
          className="floating z-50 w-84 max-w-[calc(100vw-2rem)] animate-pop overflow-hidden rounded-xl"
        >
          <Command label="Tasks" shouldFilter={false} loop>
            <Command.Input
              value={text}
              onValueChange={setText}
              placeholder="Find a task"
              className="h-11 w-full border-b border-line bg-transparent px-3.5 text-base outline-none placeholder:text-muted sm:text-sm"
            />
            <Choices
              task={task}
              allTasks={allTasks}
              text={text}
              onPick={(id) => {
                onPick(id);
                setText('');
                setIsOpen(false);
              }}
            />
          </Command>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

type ChoicesProps = Pick<PickerProps, 'task' | 'allTasks' | 'onPick'> & { text: string };

function Choices({ task, allTasks, text, onPick }: ChoicesProps) {
  // The API refuses circles. The same check here leaves those tasks out of the list.
  const links = allTasks.flatMap((other) =>
    other.waitsFor.map((dependsOnId) => ({ taskId: other.id, dependsOnId })),
  );
  const wanted = text.trim().toLowerCase();
  const choices: Task[] = [];
  for (const other of allTasks) {
    if (choices.length === MOST_SHOWN) break;
    if (!`#${other.number} ${other.title}`.toLowerCase().includes(wanted)) continue;
    if (task.waitsFor.includes(other.id)) continue;
    if (wouldMakeCircle(links, { taskId: task.id, dependsOnId: other.id })) continue;
    choices.push(other);
  }
  return (
    <Command.List className="max-h-64 overflow-y-auto p-1.5">
      <Command.Empty className="px-3 py-6 text-center text-[13px] text-pretty text-muted">
        {wanted === ''
          ? 'There is no other task it can wait for.'
          : 'No task to choose. Tasks that already wait for this one are left out.'}
      </Command.Empty>
      {choices.map((choice) => (
        <Command.Item
          key={choice.id}
          value={choice.id}
          onSelect={() => onPick(choice.id)}
          className="flex min-h-9 cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 data-[selected=true]:bg-hover"
        >
          <StatusIcon status={choice.status} size={16} />
          <span className="text-xs text-muted tabular-nums">#{choice.number}</span>
          <span className="truncate">{choice.title}</span>
        </Command.Item>
      ))}
    </Command.List>
  );
}
