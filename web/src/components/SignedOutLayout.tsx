import { useEffect } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';
import { isOfApi, useAfterLogin } from '../lib/after-login';
import { useCurrentUser } from '../lib/queries';
import { DelayStory } from './DelayStory';
import { LoadingApp } from './LoadingApp';
import { Logo } from './Logo';

// Wraps the login and sign-up pages. As soon as somebody is logged in, it sends
// them to the page they first asked for.
export function SignedOutLayout() {
  const user = useCurrentUser();
  const { from } = useAfterLogin();
  // The link in an email also works in a browser that is still logged in.
  const isResetting = useLocation().pathname === '/reset-password';
  const isDone = Boolean(user.data) && !isResetting;
  const connectAt = isDone && from && isOfApi(from) ? from : null;
  useEffect(() => {
    if (connectAt) window.location.replace(connectAt);
  }, [connectAt]);

  if (connectAt) return <LoadingApp />;
  if (isDone) return <Navigate to={from ?? '/'} replace />;

  return (
    <div className="flex min-h-dvh lg:p-2">
      <main className="flex w-full flex-col px-6 py-6 lg:w-[44%] lg:min-w-md lg:px-10">
        <Logo />
        <div className="mx-auto my-auto w-full max-w-84 py-12">
          <Outlet />
        </div>
      </main>
      <aside className="hidden flex-1 items-center justify-center rounded-2xl bg-panel p-12 ring-1 ring-line lg:flex">
        <DelayStory />
      </aside>
    </div>
  );
}
