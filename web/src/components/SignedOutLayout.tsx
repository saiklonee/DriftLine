import { Navigate, Outlet, useLocation } from 'react-router';
import { useCurrentUser } from '../lib/queries';
import { Logo } from './Logo';

// Wraps the login and sign-up pages. As soon as somebody is logged in, it sends
// them to the page they first asked for.
export function SignedOutLayout() {
  const user = useCurrentUser();
  const { state } = useLocation() as { state: { from?: string } | null };
  if (user.data) return <Navigate to={state?.from ?? '/'} replace />;

  return (
    <main className="mx-auto max-w-sm px-4 py-16 sm:py-24">
      <Logo />
      <Outlet />
    </main>
  );
}
