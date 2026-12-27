import { createContext, use } from 'react';
import type { QueryClient, QueryKey } from '@tanstack/react-query';
import type { Change, PersonHere } from '@driftline/shared';
import { queryKeys } from './queries';

export type Live = {
  /** Who has this workspace open now, you included. */
  people: PersonHere[];
  /** The connection has been gone for a few seconds. */
  isReconnecting: boolean;
  /** Tells the others which project you are looking at. */
  showProject: (projectId: string | null) => void;
};

export const LiveContext = createContext<Live>({
  people: [],
  isReconnecting: false,
  showProject: () => {},
});

export function useLive() {
  return use(LiveContext);
}

/** Loads again what these changes touched. Only what is on the screen is asked for now. */
export function refreshChanged(queryClient: QueryClient, workspaceId: string, changes: Change[]) {
  // Ten changes in one project need one request, so collect the names first.
  const keys = new Map<string, QueryKey>();
  for (const key of changes.flatMap((change) => touchedBy(change, workspaceId))) {
    keys.set(key.join('/'), key);
  }
  for (const queryKey of keys.values()) {
    // Everything in a workspace starts with this name. Here only the list is meant.
    const exact = queryKey.length === queryKeys.workspaces.length;
    void queryClient.invalidateQueries({ queryKey, exact });
  }
}

function touchedBy({ action, projectId, taskId }: Change, workspaceId: string): QueryKey[] {
  const keys: QueryKey[] = [queryKeys.audit(workspaceId)];
  switch (action.split('.')[0]) {
    case 'workspace':
      keys.push(queryKeys.workspaces);
      break;
    case 'member':
      // Your own role may be the one that changed.
      keys.push(queryKeys.members(workspaceId), queryKeys.workspaces);
      break;
    case 'role':
      // People, invites and your own rights all show or use the roles.
      keys.push(
        queryKeys.roles(workspaceId),
        queryKeys.members(workspaceId),
        queryKeys.invites(workspaceId),
        queryKeys.workspaces,
      );
      break;
    case 'invite':
      keys.push(queryKeys.invites(workspaceId));
      break;
    case 'document':
    case 'decision':
    case 'folder':
      keys.push(queryKeys.documents(workspaceId));
      break;
    case 'github':
      keys.push(queryKeys.github(workspaceId));
      break;
    case 'calendar':
      // You may have changed it in another window. Nobody else has to do anything.
      keys.push(queryKeys.calendar(workspaceId));
      break;
    case 'pull_request':
      keys.push(queryKeys.pullRequests(workspaceId, taskId!));
      break;
    case 'suggestion':
      keys.push(queryKeys.suggestions(workspaceId));
      break;
    default:
      // The list of projects also has the number of tasks and the last message.
      keys.push(queryKeys.projects(workspaceId));
  }
  // Deadlines and delays come from these three. Talking changes none of them.
  if (/^(project|task|member)\./.test(action)) keys.push(queryKeys.risk(workspaceId));
  if (/^(project|task|member|document|decision)\./.test(action)) keys.push(queryKeys.week(workspaceId));
  // A suggestion shows the task as it is now, and goes away with its task or message.
  if (/^task\.|\.deleted$/.test(action)) keys.push(queryKeys.suggestions(workspaceId));
  if (action.startsWith('message.')) {
    keys.push(queryKeys.messages(workspaceId, projectId!), queryKeys.mentions(workspaceId));
  }
  if (taskId && !action.startsWith('pull_request.')) {
    keys.push(queryKeys.tasks(workspaceId, projectId!), queryKeys.comments(workspaceId, taskId));
  }
  return keys;
}
