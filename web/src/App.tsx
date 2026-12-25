import { useQuery } from '@tanstack/react-query';
import { getHealth } from './lib/api';

// A temporary page that proves web and api can talk to each other.
// Step 6 of Stage 1 replaces it with the real screens.
export function App() {
  const health = useQuery({ queryKey: ['health'], queryFn: getHealth, retry: 1 });

  return (
    <main className="min-h-dvh bg-zinc-50 px-6 py-16 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <div className="mx-auto max-w-xl">
        <h1 className="text-2xl font-semibold">Driftline</h1>
        <p className="mt-2 text-zinc-600 dark:text-zinc-400">
          Finds delays in team chat and shows which tasks will slip, by how much, and why.
        </p>

        <div
          role="status"
          className="mt-8 flex min-h-14 items-center justify-between gap-4 rounded-md border border-zinc-300 px-4 dark:border-zinc-700"
        >
          {health.isPending && <span>Checking the API…</span>}
          {health.isSuccess && <span>The API is running.</span>}
          {health.isError && (
            <>
              <span>The API did not answer.</span>
              <button
                type="button"
                onClick={() => void health.refetch()}
                className="min-h-10 rounded-md border border-zinc-400 px-3 font-medium hover:bg-zinc-100 dark:border-zinc-600 dark:hover:bg-zinc-800"
              >
                Try again
              </button>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
