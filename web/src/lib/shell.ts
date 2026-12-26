import { useOutletContext } from 'react-router';
import type { Project, Workspace } from '@driftline/shared';

/** What the app frame lets a page do. */
export type Shell = {
  openMenu: () => void;
  openCreate: () => void;
};

export function useShell() {
  return useOutletContext<Shell>();
}

/** The workspace in the address. Only for pages inside WorkspaceLayout. */
export function useWorkspace() {
  return useOutletContext<Shell & { workspace: Workspace }>().workspace;
}

/** The project in the address. Only for pages inside ProjectLayout. */
export function useProject() {
  return useOutletContext<Shell & { workspace: Workspace; project: Project }>().project;
}
