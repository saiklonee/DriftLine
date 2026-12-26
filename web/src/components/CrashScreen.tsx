import { Component, type ReactNode } from 'react';
import { Logo } from './Logo';
import { Button } from './ui/Button';

/**
 * Without this, an error while drawing leaves an empty white page. It also catches a part of
 * the app that does not load: the network is gone, or a new version came out in the meantime
 * and the old files are no longer there. Loading the page again helps in both cases.
 * React can only do this with a class.
 */
export class CrashScreen extends Component<{ children: ReactNode }, { hasCrashed: boolean }> {
  state = { hasCrashed: false };

  static getDerivedStateFromError() {
    return { hasCrashed: true };
  }

  render() {
    if (!this.state.hasCrashed) return this.props.children;
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center px-5 text-center">
        <title>Something went wrong | Driftline</title>
        <Logo />
        <h1 className="heading mt-8 text-2xl">This page could not be shown</h1>
        <p className="mt-2 mb-6 max-w-sm text-pretty text-muted">
          Maybe there is a new version of Driftline, or your connection was gone for a moment.
          Everything you saved is still there.
        </p>
        <Button onClick={() => window.location.reload()}>Load the page again</Button>
      </main>
    );
  }
}
