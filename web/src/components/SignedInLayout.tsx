import { useMutation } from '@tanstack/react-query';
import { Dialog as Radix } from 'radix-ui';
import { useEffect, useRef, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';
import { logOut } from '../lib/api';
import { forgetUser, useCurrentUser } from '../lib/queries';
import { useReturnFocus } from '../lib/return-focus';
import type { Shell } from '../lib/shell';
import { ConnectionsDialog } from './ConnectionsDialog';
import { CreateWorkspaceDialog } from './CreateWorkspaceDialog';
import { LoadingApp } from './LoadingApp';
import { ProfileDialog } from './ProfileDialog';
import { SearchDialog } from './SearchDialog';
import { Sidebar } from './Sidebar';
import { Button } from './ui/Button';
import { FormError, LoadError } from './ui/Messages';

// Wraps every page that needs a login. The API checks again on every request:
// this only decides what to show.
export function SignedInLayout() {
  const user = useCurrentUser();
  const location = useLocation();
  const leave = useMutation({ mutationFn: logOut, onSuccess: forgetUser });
  // A guest who signs up starts fresh. A new page load, so that nothing of the guest is left
  // in memory that could send them back here.
  const signUp = useMutation({
    mutationFn: logOut,
    onSuccess: () => window.location.assign('/sign-up'),
  });
  // Only one of these can be open at a time.
  const [open, setOpen] = useState<
    'menu' | 'search' | 'create' | 'profile' | 'connections' | null
  >(null);
  const isSignedIn = Boolean(user.data);
  const returnFocus = useReturnFocus();

  // A browser starts every new page at the top. Here only the middle of the page
  // changes, so we do that ourselves, for scrolling and for the keyboard.
  const main = useRef<HTMLElement>(null);
  const shownPath = useRef(location.pathname);
  useEffect(() => {
    if (shownPath.current === location.pathname) return;
    shownPath.current = location.pathname;
    main.current?.scrollTo(0, 0);
    main.current?.focus();
  }, [location.pathname]);

  useEffect(() => {
    if (!isSignedIn) return;
    function openSearch(event: KeyboardEvent) {
      if (event.key.toLowerCase() === 'k' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        setOpen('search');
      }
    }
    window.addEventListener('keydown', openSearch);
    return () => window.removeEventListener('keydown', openSearch);
  }, [isSignedIn]);

  if (user.isPending) return <LoadingApp />;
  if (user.isError) return <LoadError error={user.error} onRetry={() => void user.refetch()} />;
  // Remember the page, so logging in brings you back to it.
  if (!user.data) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;

  const sidebar = (
    <Sidebar
      user={user.data}
      onSearch={() => setOpen('search')}
      onCreate={() => setOpen('create')}
      onProfile={() => setOpen('profile')}
      onConnections={() => setOpen('connections')}
      onLogOut={() => leave.mutate()}
    />
  );
  const shell: Shell = { openMenu: () => setOpen('menu'), openCreate: () => setOpen('create') };
  const closeWhenFalse = (isOpen: boolean) => {
    if (!isOpen) setOpen(null);
  };

  return (
    <div className="flex h-dvh md:p-2 md:pl-0">
      {/* The first stop for the Tab key. Invisible until it has the focus. */}
      <a
        href="#content"
        className="raised fixed top-3 left-3 z-50 flex h-9 items-center rounded-[10px] px-3.5 font-medium not-focus:sr-only"
      >
        Skip to content
      </a>
      <aside className="hidden w-64 shrink-0 md:block">{sidebar}</aside>
      <main
        ref={main}
        id="content"
        tabIndex={-1}
        // `relative` keeps text that is hidden for the eye inside the scrolling part. Without
        // it, such text makes the whole window scroll.
        className="relative flex min-w-0 flex-1 flex-col overflow-y-auto bg-panel outline-none md:rounded-2xl md:ring-1 md:ring-line"
      >
        {user.data.isGuest && (
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line bg-hover px-6 py-2.5 text-[13px]">
            <p className="text-pretty">
              You are looking around as a guest. Everything here is yours alone, and the AI and
              invites are off.
            </p>
            <Button
              look="quiet"
              isBusy={signUp.isPending}
              onClick={() => signUp.mutate()}
              className="h-8"
            >
              Create an account
            </Button>
          </div>
        )}
        {leave.isError && (
          <div className="border-b border-line px-6 py-2.5">
            <FormError error={leave.error} onClose={leave.reset} />
          </div>
        )}
        <Outlet context={shell} />
      </main>

      {/* On phones the sidebar slides in over the page. */}
      <Radix.Root open={open === 'menu'} onOpenChange={closeWhenFalse}>
        <Radix.Portal>
          <Radix.Overlay className="fixed inset-0 z-30 animate-fade bg-[rgb(0_0_0/0.5)] md:hidden" />
          <Radix.Content
            {...returnFocus}
            aria-describedby={undefined}
            // Following a link in the menu also closes it.
            onClick={(event) => {
              if ((event.target as Element).closest('a')) setOpen(null);
            }}
            className="fixed inset-y-0 left-0 z-30 w-72 animate-slide bg-canvas shadow-2xl focus:outline-none md:hidden"
          >
            <Radix.Title className="sr-only">Menu</Radix.Title>
            {sidebar}
          </Radix.Content>
        </Radix.Portal>
      </Radix.Root>
      <SearchDialog
        open={open === 'search'}
        onOpenChange={closeWhenFalse}
        onCreate={() => setOpen('create')}
        onLogOut={() => leave.mutate()}
      />
      <CreateWorkspaceDialog open={open === 'create'} onOpenChange={closeWhenFalse} />
      <ProfileDialog
        user={user.data}
        open={open === 'profile'}
        onOpenChange={closeWhenFalse}
      />
      <ConnectionsDialog open={open === 'connections'} onOpenChange={closeWhenFalse} />
    </div>
  );
}
