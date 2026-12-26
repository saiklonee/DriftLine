import { useOutletContext } from 'react-router';

/** What the app frame lets a page do. */
export type Shell = {
  openMenu: () => void;
  openCreate: () => void;
};

export function useShell() {
  return useOutletContext<Shell>();
}
