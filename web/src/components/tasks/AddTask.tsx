import { PlusIcon } from '@phosphor-icons/react';
import { useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import type { TaskStatus } from '@driftline/shared';
import { cn } from '../../lib/cn';
import { useSimilarTasks } from '../../lib/queries';
import { useProject, useWorkspace } from '../../lib/shell';
import { statusName, useTaskActions } from '../../lib/tasks';
import { useSettled } from '../../lib/use-settled';
import { FormError } from '../ui/Messages';
import { Spinner } from '../ui/Spinner';

type Props = { status: TaskStatus; className?: string };

/** One line. Enter saves it and leaves you ready to type the next task. */
export function AddTask({ status, className }: Props) {
  const [title, setTitle] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const { create } = useTaskActions();
  const settled = useSettled(title.trim(), 350);
  const similar = useSimilarTasks(useWorkspace().id, useProject().id, settled).data ?? [];
  const isHinted = title.trim() !== '' && !create.isPending && similar.length > 0;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (title.trim() === '' || create.isPending) return;
    create.mutate({ title, status }, { onSuccess: () => setTitle('') });
    input.current?.focus();
  }

  return (
    <form onSubmit={submit} className={className}>
      <div className="group relative">
        <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted">
          {create.isPending ? <Spinner size={16} /> : <PlusIcon size={16} aria-hidden />}
        </span>
        <input
          ref={input}
          value={title}
          onChange={(event) => {
            setTitle(event.target.value);
            create.reset();
          }}
          // Not `disabled` while saving: that would take the keyboard focus away.
          readOnly={create.isPending}
          aria-label={`Add a task to ${statusName[status]}`}
          placeholder="Add a task"
          maxLength={200}
          enterKeyHint="done"
          className={cn(
            'h-10 w-full rounded-[10px] border border-transparent bg-hover pr-3 pl-9 text-base transition-colors placeholder:text-muted hover:border-line focus-visible:border-accent focus-visible:bg-well focus-visible:outline-offset-0 sm:text-sm',
            create.isPending && 'text-muted',
          )}
        />
      </div>
      {/* Always there, because screen readers only announce a change inside something they know. */}
      <p role="status" className="px-3 text-[13px] leading-relaxed text-pretty text-muted">
        {isHinted && (
          <span className="mt-1.5 block animate-fade wrap-anywhere">
            Looks like{' '}
            {similar.map((task, index) => (
              <span key={task.number}>
                {index > 0 && ' and '}
                <Link
                  to={`?task=${task.number}`}
                  className="font-medium text-ink underline decoration-line underline-offset-3 hover:decoration-current"
                >
                  {task.title}
                </Link>
              </span>
            ))}
          </span>
        )}
      </p>
      {create.isError && (
        <div className="mt-2">
          <FormError error={create.error} onClose={create.reset} />
        </div>
      )}
    </form>
  );
}
