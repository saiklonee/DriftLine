import type { Member } from '@driftline/shared';
import { cn } from '../lib/cn';
import { Avatar } from './Avatar';

type Props = { member: Member; isHere: boolean; className?: string };

/** A face with a dot when that person has the workspace open now. */
export function PersonHere({ member, isHere, className }: Props) {
  return (
    <span className="relative flex shrink-0">
      <Avatar
        name={member.name}
        image={member.image}
        className={cn('size-7 text-[10px]', className, !isHere && 'opacity-45 grayscale')}
      />
      {isHere && (
        <span
          aria-hidden
          className="absolute -right-px -bottom-px size-2 rounded-full bg-accent ring-2 ring-panel"
        />
      )}
    </span>
  );
}
