import { useRef } from 'react';

/**
 * Gives the keyboard focus back to where it was when a dialog closes. Radix only
 * does this for dialogs opened by its own trigger button, and ours are opened
 * from code. Put the result on Radix.Content.
 */
export function useReturnFocus() {
  const opener = useRef<HTMLElement | null>(null);
  return {
    onOpenAutoFocus: () => {
      const focused = document.activeElement as HTMLElement | null;
      // An entry in a menu is gone by the time the dialog closes. The menu is
      // labelled by the button that opened it, so remember that button.
      const menuButton = focused?.closest('[role=menu]')?.getAttribute('aria-labelledby');
      opener.current = menuButton ? document.getElementById(menuButton) : focused;
    },
    onCloseAutoFocus: (event: Event) => {
      event.preventDefault();
      // The dialog may have opened a new page, which takes the focus itself.
      if (document.activeElement !== document.body) return;
      const isStillThere = opener.current?.isConnected && opener.current !== document.body;
      const target = isStillThere ? opener.current : document.getElementById('content');
      target?.focus();
    },
  };
}
