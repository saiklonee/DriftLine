import { CaretRightIcon, ListIcon } from '@phosphor-icons/react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useShell } from '../lib/shell';
import { Button } from './ui/Button';

/** One step of the path. The page you are on needs no link. */
export type Step = { name: string; to?: string };

type Props = {
  /** Where you are, below "Workspaces". */
  path?: Step[];
  /** Shown at the right end. */
  children?: ReactNode;
};

/** The bar above every page. */
export function TopBar({ path = [], children }: Props) {
  const { openMenu } = useShell();
  return (
    <header className="sticky top-0 z-10 flex h-13 shrink-0 items-center gap-2 border-b border-line bg-panel px-3 md:px-6">
      <Button look="ghost" size="icon" onClick={openMenu} aria-label="Open menu" className="md:hidden">
        <ListIcon size={20} aria-hidden />
      </Button>
      <nav aria-label="Breadcrumb" className="min-w-0">
        <ol className="flex items-center gap-2 text-[13px] text-muted">
          {/* Hidden on phones when there is more to show. The menu has the same link. */}
          <li className="last:text-ink not-last:max-md:hidden">
            <Link to="/" className="transition-colors hover:text-ink">
              Workspaces
            </Link>
          </li>
          {/* Phones have room for the last two steps. A long name is cut off, but
              the page you are on keeps its space. */}
          {path.map((step, index) => (
            <li
              key={index}
              className="group flex min-w-0 items-center gap-2 last:max-w-36 last:shrink-0 last:text-ink md:last:max-w-80 max-md:not-nth-last-[-n+2]:hidden"
            >
              <CaretRightIcon
                size={10}
                className="shrink-0 text-muted max-md:group-nth-2:hidden max-md:group-nth-last-2:hidden"
                aria-hidden
              />
              {step.to ? (
                <Link to={step.to} className="truncate transition-colors hover:text-ink">
                  {step.name}
                </Link>
              ) : (
                <span className="truncate">{step.name}</span>
              )}
            </li>
          ))}
        </ol>
      </nav>
      {children && <div className="ml-auto shrink-0 pl-2">{children}</div>}
    </header>
  );
}
