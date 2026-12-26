import { CircleNotchIcon } from '@phosphor-icons/react';

/** Turns while something is being saved. The words next to it say what. */
export function Spinner({ size = 15 }: { size?: number }) {
  return <CircleNotchIcon size={size} weight="bold" className="shrink-0 animate-spin" aria-hidden />;
}
