import { Link } from 'react-router';
import { Logo } from '../components/Logo';

export function NotFoundPage() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-5 text-center">
      <title>Page not found | Driftline</title>
      <Logo />
      <h1 className="heading mt-8 text-2xl">Page not found</h1>
      <p className="mt-2 text-muted">Check the address, or start from your workspaces.</p>
      <Link
        to="/"
        className="raised mt-6 inline-flex h-9 items-center rounded-[10px] px-3.5 font-medium"
      >
        Your workspaces
      </Link>
    </main>
  );
}
