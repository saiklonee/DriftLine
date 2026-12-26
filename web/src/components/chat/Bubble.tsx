import type { ReactNode } from 'react';
import type { Member } from '@driftline/shared';
import { cn } from '../../lib/cn';
import { Avatar } from '../Avatar';
import { SaidTime } from './Said';

type Props = {
  /** Your own messages are on the right, all others on the left. */
  isMine: boolean;
  name: string;
  /** Missing for people who left the workspace. */
  member?: Member;
  at: Date;
  note?: string;
  actions?: ReactNode;
  /** What stands below the bubble, such as "Not sent". */
  footer?: ReactNode;
  children: ReactNode;
};

/** One message in the chat. */
export function Bubble({ isMine, name, member, at, note, actions, footer, children }: Props) {
  return (
    <div className={cn('group flex gap-3', isMine && 'justify-end')}>
      {!isMine && <Avatar name={name} image={member?.image} className="mt-0.5" />}
      <div
        className={cn('flex max-w-[85%] min-w-0 flex-col md:max-w-[65%]', isMine && 'items-end')}
      >
        <div className="flex min-h-6 max-w-full items-center gap-2">
          {/* On the right it can only be you, so only a screen reader has to say it. */}
          <span className={isMine ? 'sr-only' : 'truncate font-medium'}>
            {isMine ? 'You' : name}
          </span>
          {/* The menu is next to the time, on the side away from the edge. */}
          {actions && <span className={cn('shrink-0', !isMine && 'order-last')}>{actions}</span>}
          {note && <span className="shrink-0 text-xs text-muted">{note}</span>}
          <SaidTime at={at} />
        </div>
        <div
          className={cn(
            'mt-1 w-fit max-w-full rounded-2xl px-3.5 py-2',
            // The corner next to the person is sharper, so it points to who said it.
            isMine ? 'rounded-tr-md bg-accent/15' : 'rounded-tl-md bg-hover',
          )}
        >
          {children}
        </div>
        {footer}
      </div>
    </div>
  );
}
