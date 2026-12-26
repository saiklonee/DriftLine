import {
  AtIcon,
  BellIcon,
  CalendarBlankIcon,
  LightbulbIcon,
  WarningIcon,
  type Icon,
} from '@phosphor-icons/react';
import { Popover } from 'radix-ui';
import { useState } from 'react';
import { Link } from 'react-router';
import { cn } from '../lib/cn';
import { useNotices, type Notice } from '../lib/notices';
import { buttonStyle } from './ui/Button';

const icons: Record<Notice['kind'], { Icon: Icon; color: string }> = {
  late: { Icon: WarningIcon, color: 'text-late' },
  due: { Icon: CalendarBlankIcon, color: 'text-muted' },
  mention: { Icon: AtIcon, color: 'text-accent' },
  suggestion: { Icon: LightbulbIcon, color: 'text-accent' },
};

/** The bell. Closing the list marks everything in it as seen. */
export function Notices() {
  const { notices, newCount, markSeen } = useNotices();
  const [isOpen, setIsOpen] = useState(false);

  function change(open: boolean) {
    setIsOpen(open);
    // Not when it opens: you would not see any more which ones are new.
    if (!open) markSeen();
  }

  return (
    <Popover.Root open={isOpen} onOpenChange={change}>
      <Popover.Trigger
        aria-label={newCount > 0 ? `Notifications, ${newCount} new` : 'Notifications'}
        className={cn(
          buttonStyle({ look: 'ghost', size: 'icon' }),
          'relative data-[state=open]:bg-hover data-[state=open]:text-ink',
        )}
      >
        <BellIcon size={19} aria-hidden />
        {newCount > 0 && (
          <span
            aria-hidden
            className="absolute top-0.5 right-0 flex h-4 min-w-4 animate-pop items-center justify-center rounded-full bg-accent px-1 text-[10px] font-semibold text-panel tabular-nums ring-2 ring-panel"
          >
            {newCount > 9 ? '9+' : newCount}
          </span>
        )}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          aria-label="Notifications"
          align="end"
          sideOffset={8}
          collisionPadding={12}
          className="floating z-50 flex max-h-[min(32rem,var(--radix-popover-content-available-height))] w-96 max-w-[calc(100vw-1.5rem)] animate-pop flex-col rounded-xl"
        >
          <h2 className="shrink-0 border-b border-line px-4 py-3 font-medium">Notifications</h2>
          {notices.length === 0 ? (
            <p className="px-6 py-10 text-center leading-relaxed text-pretty text-muted">
              Nothing needs your attention. You hear here when your tasks are due or will be late,
              when someone mentions you, and when the AI has a suggestion for you.
            </p>
          ) : (
            <ul className="overflow-y-auto p-1.5">
              {notices.map((notice) => (
                <NoticeItem key={notice.key} notice={notice} onOpen={() => change(false)} />
              ))}
            </ul>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function NoticeItem({ notice, onOpen }: { notice: Notice; onOpen: () => void }) {
  const { Icon, color } = icons[notice.kind];
  return (
    <li>
      <Link
        to={notice.to}
        onClick={onOpen}
        className="flex gap-3 rounded-lg px-2.5 py-2.5 transition-colors hover:bg-hover focus-visible:-outline-offset-2"
      >
        <Icon size={18} weight="fill" className={cn('mt-px shrink-0', color)} aria-hidden />
        <span className="min-w-0 flex-1">
          <span className={cn('line-clamp-2 leading-snug wrap-anywhere', notice.isNew && 'font-medium')}>
            {notice.title}
          </span>
          <span className="mt-0.5 line-clamp-2 text-[13px] leading-snug wrap-anywhere text-muted">
            {notice.text}
          </span>
        </span>
        {notice.isNew && (
          <span className="mt-1.5 size-2 shrink-0 rounded-full bg-accent">
            <span className="sr-only">New</span>
          </span>
        )}
      </Link>
    </li>
  );
}
