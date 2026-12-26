import { PaperPlaneRightIcon } from '@phosphor-icons/react';
import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { flushSync } from 'react-dom';
import type { Member } from '@driftline/shared';
import { cn } from '../../lib/cn';
import { Avatar } from '../Avatar';
import { Button } from '../ui/Button';
import { isSendKey, TextArea } from '../ui/TextArea';

const MOST_SHOWN = 6;

type Props = {
  projectName: string;
  /** The people you can mention: everyone but yourself. */
  people: Member[];
  onSend: (body: string) => void;
};

/** Where you write a message. Typing @ offers the people of the workspace. */
export function Composer({ projectName, people, onSend }: Props) {
  const [body, setBody] = useState('');
  const [caret, setCaret] = useState(0);
  const [active, setActive] = useState(0);
  // Escape closes the list until you type the next character.
  const [isClosed, setIsClosed] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const listId = useId();

  const typed = nameBefore(body, caret);
  const choices = isClosed || typed === null ? [] : matching(people, typed);
  const isOpen = choices.length > 0;

  function submit() {
    if (body.trim() === '') return;
    onSend(body);
    setBody('');
  }

  function pick(person: Member) {
    const start = caret - typed!.length;
    const rest = body.slice(caret).replace(/^ /, '');
    const next = start + person.name.length + 1;
    // The text has to be there before the cursor can go to its place in it.
    flushSync(() => {
      setBody(`${body.slice(0, start)}${person.name} ${rest}`);
      setCaret(next);
    });
    field.current?.focus();
    field.current?.setSelectionRange(next, next);
  }

  function onKeyDown(event: KeyboardEvent) {
    if (isOpen && !event.nativeEvent.isComposing) {
      const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
      if (step) {
        event.preventDefault();
        return setActive((active + step + choices.length) % choices.length);
      }
      if ((event.key === 'Enter' && !event.shiftKey) || event.key === 'Tab') {
        event.preventDefault();
        return pick(choices[active]!);
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        return setIsClosed(true);
      }
    }
    if (!isSendKey(event)) return;
    event.preventDefault();
    submit();
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      className="relative flex shrink-0 items-end gap-2 pt-2"
    >
      {isOpen && (
        <ul
          id={listId}
          role="listbox"
          aria-label="People you can mention"
          className="floating absolute bottom-full left-0 z-10 w-72 max-w-full animate-pop rounded-xl p-1.5"
        >
          {choices.map((person, index) => (
            <li
              key={person.userId}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === active}
              // Pressing a button would take the cursor out of the text.
              onPointerDown={(event) => event.preventDefault()}
              onPointerMove={() => setActive(index)}
              onClick={() => pick(person)}
              className={cn(
                'flex h-11 cursor-pointer items-center gap-2.5 rounded-lg px-2.5 sm:h-10',
                index === active && 'bg-hover',
              )}
            >
              <Avatar name={person.name} image={person.image} className="size-6 text-[9px]" />
              <span className="truncate">{person.name}</span>
              {person.jobTitle && (
                <span className="ml-auto max-w-1/2 shrink-0 truncate text-xs text-muted">
                  {person.jobTitle}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      <TextArea
        ref={field}
        label={`Message in ${projectName}`}
        placeholder="Message, or @ to mention"
        value={body}
        onChange={(event) => {
          setBody(event.target.value);
          setCaret(event.target.selectionStart);
          setActive(0);
          setIsClosed(false);
        }}
        onSelect={(event) => setCaret(event.currentTarget.selectionStart)}
        onBlur={() => setIsClosed(true)}
        onKeyDown={onKeyDown}
        aria-autocomplete="list"
        aria-controls={isOpen ? listId : undefined}
        aria-activedescendant={isOpen ? `${listId}-${active}` : undefined}
        maxLength={2000}
        className="max-h-40 min-h-10"
      />
      <p role="status" className="sr-only">
        {isOpen && `${choices.length} ${choices.length === 1 ? 'person' : 'people'} to mention`}
      </p>
      <Button
        type="submit"
        size="icon"
        disabled={body.trim() === ''}
        aria-label="Send"
        className="size-10"
      >
        <PaperPlaneRightIcon size={18} weight="fill" aria-hidden />
      </Button>
    </form>
  );
}

/** What stands between the last @ and the cursor, or null. "Hi @mi|" gives "mi". */
function nameBefore(text: string, caret: number) {
  // The @ has to start a word, so an email address does not open the list.
  return /(?:^|[\s(])@([^@\n]{0,40})$/.exec(text.slice(0, caret))?.[1] ?? null;
}

/** People with a first or last name that starts like this. */
function matching(people: Member[], typed: string) {
  const wanted = typed.toLowerCase();
  return people
    .filter(({ name }) => ` ${name}`.toLowerCase().includes(` ${wanted}`))
    .slice(0, MOST_SHOWN);
}
