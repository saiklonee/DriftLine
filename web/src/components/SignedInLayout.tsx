import { useMutation } from '@tanstack/react-query';
import { Link, Navigate, Outlet, useLocation } from 'react-router';
import { logOut } from '../lib/api';
import { forgetUser, useCurrentUser } from '../lib/queries';
import { Button } from './Button';
import { Logo } from './Logo';
import { LoadError, Loading } from './Messages';

// Wraps every page that needs a login. The API checks again on every request:
// this only decides what to show.
export function SignedInLayout() {
  const user = useCurrentUser();
  const location = useLocation();
  const leave = useMutation({ mutationFn: logOut, onSuccess: forgetUser });

  if (user.isPending) return <Page><Loading what="Driftline" /></Page>;
  if (user.isError) {
    return <Page><LoadError error={user.error} onRetry={() => void user.refetch()} /></Page>;
  }
  // Remember the page, so logging in brings you back to it.
  if (!user.data) return <Navigate to="/login" replace state={{ from: location.pathname }} />;

  return (
    <>
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-4 px-4 py-2 sm:px-6">
          <Link to="/" className="rounded-sm">
            <Logo />
          </Link>
          <div className="flex min-w-0 items-center gap-3">
            <span className="truncate text-muted">{user.data.name}</span>
            <Button look="quiet" onClick={() => leave.mutate()} disabled={leave.isPending}>
              Log out
            </Button>
          </div>
        </div>
        {leave.isError && (
          <p role="alert" className="mx-auto max-w-3xl px-4 pb-2 text-danger sm:px-6">
            {leave.error.message}
          </p>
        )}
      </header>
      <Page>
        <Outlet />
      </Page>
    </>
  );
}

function Page({ children }: { children: React.ReactNode }) {
  return <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">{children}</main>;
}
