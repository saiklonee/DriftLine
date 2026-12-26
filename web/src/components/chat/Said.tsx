import type { ReactNode } from 'react';
import { splitMentions, type Member } from '@driftline/shared';
import { cn } from '../../lib/cn';
import { Avatar } from '../Avatar';

const timeFormat = new Intl.DateTimeFormat(undefined, { timeStyle: 'short' });
const fullFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'full', timeStyle: 'short' });
const dayFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

type Props = {
  name: string;
  /** Missing for people who left the workspace. */
  member?: Member;
  at: Date;
  /** Shows the day as well, where no heading says it. */
  withDay?: boolean;
  /** "edited" or "sending". */
  note?: string;
  actions?: ReactNode;
  children: ReactNode;
};

/** One thing that someone said: a comment on a task or a message in the chat. */
export function Said({ name, member, at, withDay, note, actions, children }: Props) {
  return (
    <div className="group flex gap-3">
      <Avatar name={name} image={member?.image} className="mt-0.5" />
      <div className="min-w-0 flex-1">
        <div className="flex min-h-6 items-center gap-2">
          <span className="truncate font-medium">{name}</span>
          <time
            dateTime={at.toISOString()}
            title={fullFormat.format(at)}
            className="shrink-0 text-xs text-muted"
          >
            {withDay && `${dayFormat.format(at)}, `}
            {timeFormat.format(at)}
          </time>
          {note && <span className="shrink-0 text-xs text-muted">{note}</span>}
          {actions && <span className="ml-auto shrink-0">{actions}</span>}
        </div>
        {children}
      </div>
    </div>
  );
}

type TextProps = {
  /** The people it mentions, with the names that stand in the text. */
  mentions?: { userId: string; name: string }[];
  myId?: string;
  children: string;
};

/** Keeps the line breaks that people typed, and marks the names of mentioned people. */
export function SaidText({ mentions = [], myId, children }: TextProps) {
  const myName = mentions.find((mention) => mention.userId === myId)?.name.toLowerCase();
  const parts = splitMentions(
    children,
    mentions.map((mention) => mention.name),
  );
  return (
    <p className="leading-relaxed whitespace-pre-wrap wrap-anywhere">
      {parts.map(({ text, isMention }, index) =>
        isMention ? (
          <span
            key={index}
            className={cn(
              'rounded-md bg-accent/10 box-decoration-clone px-1 py-0.5 font-medium text-accent',
              text.slice(1).toLowerCase() === myName && 'bg-accent text-panel',
            )}
          >
            {text}
          </span>
        ) : (
          text
        ),
      )}
    </p>
  );
}
