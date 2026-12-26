import { Logo } from './Logo';

export function LoadingApp() {
  return (
    <div role="status" aria-label="Loading Driftline" className="flex h-dvh items-center justify-center">
      <span className="animate-pulse">
        <Logo />
      </span>
    </div>
  );
}
