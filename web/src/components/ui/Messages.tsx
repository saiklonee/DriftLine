import { CheckCircleIcon, WarningCircleIcon, WifiSlashIcon } from '@phosphor-icons/react';
import { Button } from './Button';

/** For a page that could not load. */
export function LoadError({ error, onRetry }: { error: Error; onRetry: () => void }) {
  return (
    <div role="alert" className="mx-auto flex max-w-sm flex-col items-center py-20 text-center">
      <WifiSlashIcon size={28} className="text-muted" aria-hidden />
      <p className="mt-4 mb-5 leading-relaxed text-pretty">{error.message}</p>
      <Button look="quiet" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}

/** For a form that could not be sent. Shows nothing when there is no error. */
export function FormError({ error }: { error: Error | null }) {
  if (!error) return null;
  return (
    <p role="alert" className="flex gap-2 text-danger">
      <WarningCircleIcon size={18} weight="fill" className="mt-px shrink-0" aria-hidden />
      {error.message}
    </p>
  );
}

/** Next to a save button. The empty text is always there, because screen readers
    only announce a change inside something they already know. */
export function SavedNote({ show }: { show: boolean }) {
  return (
    <p role="status">
      {show && (
        <span className="flex animate-fade items-center gap-1.5 text-muted">
          <CheckCircleIcon size={17} weight="fill" className="text-accent" aria-hidden />
          Saved
        </span>
      )}
    </p>
  );
}
