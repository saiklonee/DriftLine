import { CheckCircleIcon, WarningCircleIcon, WifiSlashIcon, XIcon } from '@phosphor-icons/react';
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

type FormErrorProps = {
  error: Error | null;
  /** Adds a button that hides the message, for places where it would stay forever. */
  onClose?: () => void;
};

/** For a form that could not be sent. Shows nothing when there is no error. */
export function FormError({ error, onClose }: FormErrorProps) {
  if (!error) return null;
  return (
    <p role="alert" className="flex gap-2 text-danger">
      <WarningCircleIcon size={18} weight="fill" className="mt-px shrink-0" aria-hidden />
      {error.message}
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Hide this message"
          className="-my-1 ml-auto flex size-7 shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-hover"
        >
          <XIcon size={14} weight="bold" aria-hidden />
        </button>
      )}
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
