import { Link } from 'react-router';

export function NotFoundPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
      <title>Page not found | Driftline</title>
      <h1 className="text-2xl font-semibold tracking-tight">Page not found</h1>
      <p className="mt-4">
        <Link to="/" className="text-accent underline">
          Your workspaces
        </Link>
      </p>
    </main>
  );
}
