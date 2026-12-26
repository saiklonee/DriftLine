import type { Member } from '@driftline/shared';
import { cn } from '../lib/cn';

type Props = { name: string; image?: string | null; className?: string };

/** A person's photo, or their initials. Decoration only: the name is always next to it. */
export function Avatar({ name, image, className }: Props) {
  const shape = cn('size-8 shrink-0 rounded-full', className);
  if (image) return <img src={image} alt="" className={cn('object-cover', shape)} />;

  const words = name.trim().split(/\s+/);
  const initials = words[0]!.charAt(0) + (words.length > 1 ? words.at(-1)!.charAt(0) : '');
  return (
    <span
      aria-hidden
      className={cn(
        'flex items-center justify-center bg-linear-to-br from-[#4a67ea] to-[#7f55d8] text-xs font-semibold text-white uppercase',
        shape,
      )}
    >
      {initials}
    </span>
  );
}

const SHOWN = 3;

/** Overlapping faces, and "+3" for the people who do not fit. */
export function AvatarStack({ members }: { members: Member[] }) {
  const rest = members.length - SHOWN;
  return (
    <span aria-hidden className="flex -space-x-1">
      {members.slice(0, SHOWN).map((member) => (
        <Avatar
          key={member.userId}
          name={member.name}
          image={member.image}
          className="size-7 text-[10px] ring-2 ring-panel"
        />
      ))}
      {rest > 0 && (
        <span className="z-1 flex h-7 min-w-7 items-center justify-center rounded-full bg-canvas px-1.5 text-[11px] font-medium text-muted ring-2 ring-panel">
          +{rest}
        </span>
      )}
    </span>
  );
}
