import type { CSSProperties, ReactNode } from 'react';
import { LogoTile } from './LogoTile';

type Props = { name: string; color: string; logo?: string | null; badge?: ReactNode };

/** A workspace drawn as a folder. Decoration only: the name is always next to it.
    WorkspaceTile finds the parts by their data attributes and moves them. */
export function Folder({ name, color, logo, badge }: Props) {
  return (
    <div
      aria-hidden
      data-folder
      className="relative aspect-[200/150] w-full"
      style={{ '--folder': color } as CSSProperties}
    >
      <svg viewBox="0 0 200 150" className="absolute inset-0 size-full">
        <path
          d="M16 12h50c6 0 10 2 14 6l5 5c4 4 8 6 14 6h85c9 0 16 7 16 16v89c0 9-7 16-16 16H16c-9 0-16-7-16-16V28c0-9 7-16 16-16z"
          className="fill-[color-mix(in_oklab,var(--folder)_66%,black)]"
        />
      </svg>
      <Sheet className="left-[10%] -rotate-6" />
      <Sheet className="right-[10%] rotate-5" />
      <div
        data-folder-front
        className="folder-front absolute inset-x-0 top-[37%] bottom-0 flex items-end justify-between rounded-[14px] p-[7%]"
      >
        {logo ? (
          <LogoTile logo={logo} className="w-[27%] rounded-[10px]" />
        ) : (
          <span className="heading text-[2.6em] leading-[0.75] text-white/85 uppercase">
            {name.trim().charAt(0)}
          </span>
        )}
        {badge && (
          <span className="-mr-0.5 -mb-0.5 flex h-6 items-center gap-1 rounded-lg bg-[rgb(0_0_0/0.34)] px-2 text-xs font-medium text-white ring-1 ring-white/15 ring-inset">
            {badge}
          </span>
        )}
      </div>
    </div>
  );
}

// A sheet of paper with a tiny plan on it.
function Sheet({ className }: { className: string }) {
  return (
    <div
      data-folder-sheet
      className={`absolute top-[13%] flex h-[70%] w-[46%] flex-col gap-[7%] rounded-lg bg-linear-to-b from-white to-[#dcdce4] p-[5%] shadow-[0_1px_4px_rgb(0_0_0/0.3)] ${className}`}
    >
      <span className="h-[5%] w-[45%] rounded-full bg-(--folder) opacity-70" />
      <span className="ml-[20%] h-[5%] w-[55%] rounded-full bg-[#b9b9c6]" />
      <span className="ml-[45%] h-[5%] w-[45%] rounded-full bg-[#b9b9c6]" />
    </div>
  );
}

/** The same folder, small enough for the sidebar and lists. */
export function FolderIcon({ color, className }: { color: string; className?: string }) {
  return (
    <svg
      viewBox="0 0 20 16"
      className={className ?? 'h-3.5 w-4.5 shrink-0'}
      style={{ '--folder': color } as CSSProperties}
      aria-hidden
    >
      <path
        d="M2.5 0h4c.8 0 1.300.3 1.800.8l.7.7c.4.4.8.5 1.400.5h7.100C18.900 2 20 3.100 20 4.500v9c0 1.400-1.100 2.500-2.500 2.500h-15A2.500 2.500 0 0 1 0 13.500v-11C0 1.100 1.100 0 2.500 0z"
        className="fill-[color-mix(in_oklab,var(--folder)_65%,black)]"
      />
      <rect y="4.500" width="20" height="11.500" rx="2.500" className="fill-(--folder)" />
      <path d="M2.500 5h15" className="stroke-white/40" strokeWidth="0.800" strokeLinecap="round" />
    </svg>
  );
}
