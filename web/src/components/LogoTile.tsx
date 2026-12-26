import { cn } from '../lib/cn';

/** A logo on a white tile, because most logos are drawn for a white page. */
export function LogoTile({ logo, className }: { logo: string; className?: string }) {
  return (
    <img
      src={logo}
      alt=""
      className={cn(
        'aspect-square shrink-0 bg-white object-contain ring-1 ring-[rgb(0_0_0/0.12)]',
        className,
      )}
    />
  );
}
