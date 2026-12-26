import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';

const tones = {
  neutral: 'text-muted',
  accent: 'text-accent',
  violet: 'text-violet',
  teal: 'text-teal',
  late: 'text-late',
};

type Props = { tone: keyof typeof tones; className?: string; children: ReactNode };

/** A small tinted label. The tint is made from the text colour. */
export function Chip({ tone, className, children }: Props) {
  return (
    <span
      className={cn(
        'inline-flex h-6 shrink-0 items-center gap-1.5 rounded-lg bg-current/10 px-2 text-xs font-medium whitespace-nowrap ring-1 ring-current/10 ring-inset',
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
