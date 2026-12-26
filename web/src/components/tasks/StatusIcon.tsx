import { CheckCircleIcon, CircleHalfIcon, CircleIcon } from '@phosphor-icons/react';
import type { TaskStatus } from '@driftline/shared';

/** The words are always next to it, or on the button around it. */
export function StatusIcon({ status, size = 18 }: { status: TaskStatus; size?: number }) {
  if (status === 'done') {
    return <CheckCircleIcon size={size} weight="fill" className="shrink-0 text-accent" aria-hidden />;
  }
  if (status === 'in_progress') {
    return <CircleHalfIcon size={size} weight="fill" className="shrink-0 text-accent" aria-hidden />;
  }
  return <CircleIcon size={size} className="shrink-0 text-muted" aria-hidden />;
}
