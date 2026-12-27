import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { LoadingApp } from '../components/LoadingApp';
import { Logo } from '../components/Logo';
import { Button, buttonStyle } from '../components/ui/Button';
import { createExample, enterAsGuest } from '../lib/api';
import { queryKeys, useCurrentUser } from '../lib/queries';

// For people who only want to look, such as recruiters: one click, no email, no password.
// They get a guest account and a filled workspace of their own, which nobody else sees.
export function ExplorePage() {
  const user = useCurrentUser();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const enter = useMutation({
    mutationFn: async () => {
      await enterAsGuest();
      return createExample();
    },
    onSuccess: async ({ slug }) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.currentUser });
      // The chat, because that is where a delay is found.
      await navigate(`/w/${slug}/p/online-shop/chat`, { replace: true });
    },
  });
  // Only once, also when React runs this twice while developing.
  const isStarted = useRef(false);
  const isLoggedOut = user.data === null;
  useEffect(() => {
    if (!isLoggedOut || isStarted.current) return;
    isStarted.current = true;
    enter.mutate();
  }, [isLoggedOut, enter]);

  // Someone who is logged in already, also a guest who comes back, finds their workspaces.
  if (user.data) {
    return enter.isPending || enter.isSuccess ? <LoadingApp /> : <Navigate to="/" replace />;
  }

  return (
    <div className="flex min-h-dvh flex-col px-6 py-6 lg:px-10">
      <header>
        <Logo />
      </header>
      <main className="m-auto flex w-full max-w-sm flex-col items-center py-12 text-center">
        <title>Explore Driftline</title>
        {enter.isError ? (
          <>
            <h1 className="heading text-2xl">That did not work</h1>
            <p role="alert" className="mt-2 mb-6 leading-relaxed text-pretty text-muted">
              {enter.error.message}
            </p>
            <div className="flex gap-2">
              <Button onClick={() => enter.mutate()}>Try again</Button>
              <Link to="/login" className={buttonStyle({ look: 'quiet' })}>
                Log in
              </Link>
            </div>
          </>
        ) : (
          <>
            <h1 className="heading text-2xl">Setting up a workspace for you</h1>
            <p role="status" className="mt-2 leading-relaxed text-pretty text-muted">
              With a team, two projects, a chat and a delay that the AI found. It takes a few
              seconds.
            </p>
          </>
        )}
      </main>
    </div>
  );
}
