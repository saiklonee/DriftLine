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
