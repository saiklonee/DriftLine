import { Button } from './Button';

export function Loading({ what }: { what: string }) {
  return (
    <p role="status" className="py-6 text-muted">
      Loading {what}…
    </p>
  );
}

/** For a page that could not load. */
export function LoadError({ error, onRetry }: { error: Error; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-4 py-6">
      <p>{error.message}</p>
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
    <p role="alert" className="text-danger">
      {error.message}
    </p>
  );
}
