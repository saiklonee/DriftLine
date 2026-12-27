import {
  ChatCircleIcon,
  FileTextIcon,
  HeartbeatIcon,
  KanbanIcon,
  ListChecksIcon,
} from '@phosphor-icons/react';
import { NavLink, useLocation } from 'react-router';
import { cn } from '../lib/cn';

type Props = { address: string; hasUnread: boolean };

/** Five views of the same project. The highlight glides to the one you open. */
export function ProjectTabs({ address, hasUnread }: Props) {
  const { pathname } = useLocation();
  const tabs = [
    { to: address, name: 'List', Icon: ListChecksIcon },
    { to: `${address}/board`, name: 'Board', Icon: KanbanIcon },
    { to: `${address}/health`, name: 'Health', Icon: HeartbeatIcon },
    { to: `${address}/docs`, name: 'Docs', Icon: FileTextIcon },
    { to: `${address}/chat`, name: 'Chat', Icon: ChatCircleIcon },
  ];
  const position = tabs.findIndex((tab) => tab.to === pathname.replace(/\/$/, ''));

  return (
    <nav
      aria-label="Project views"
      className="relative grid shrink-0 grid-cols-5 rounded-[10px] bg-hover p-0.5 ring-1 ring-line ring-inset max-sm:w-full"
    >
      {/* In the colour of the buttons that do something, so you see at once where you are. */}
      <span
        aria-hidden
        className="raised-accent absolute inset-y-0.5 left-0.5 w-[calc((100%-0.25rem)/5)] rounded-lg transition-transform duration-250 ease-[cubic-bezier(0.2,0.9,0.3,1)]"
        style={{ transform: `translateX(${Math.max(position, 0) * 100}%)` }}
      />
      {tabs.map(({ to, name, Icon }, index) => (
        <NavLink
          key={name}
          to={to}
          end
          className={cn(
            'relative flex h-8 items-center justify-center gap-1.5 rounded-lg px-3 font-medium transition-colors max-sm:px-1',
            index === position ? 'text-white' : 'text-muted hover:bg-hover hover:text-ink',
          )}
        >
          <Icon
            size={16}
            weight={index === position ? 'fill' : 'regular'}
            className="max-sm:hidden"
            aria-hidden
          />
          {name}
          {/* Keeps its space when there is nothing new, so the tabs do not move. */}
          {name === 'Chat' && (
            <span
              className={cn(
                'size-1.5 rounded-full bg-accent',
                (!hasUnread || index === position) && 'invisible',
              )}
            >
              <span className="sr-only">New messages</span>
            </span>
          )}
        </NavLink>
      ))}
    </nav>
  );
}
