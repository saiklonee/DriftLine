import { LogoMark } from './LogoMark';

export function Logo() {
  return (
    <span className="heading inline-flex items-center gap-2 text-[15px]">
      <LogoMark className="size-6" />
      Driftline
    </span>
  );
}
