import {
  MutationCache,
  QueryCache,
  QueryClient,
  useInfiniteQuery,
  useQuery,
} from '@tanstack/react-query';
import {
  ApiError,
  getAuditPage,
  getCurrentUser,
  getInvites,
  getMembers,
  getProjects,
  getWorkspaces,
} from './api';

// TanStack Query keeps answers from the API in memory, under these names.
export const queryKeys = {
  currentUser: ['current-user'],
  workspaces: ['workspaces'],
  // These start with 'workspaces' too, so refreshing or forgetting that key also
  // refreshes or forgets everything inside every workspace.
  members: (workspaceId: string) => ['workspaces', workspaceId, 'members'],
  invites: (workspaceId: string) => ['workspaces', workspaceId, 'invites'],
  projects: (workspaceId: string) => ['workspaces', workspaceId, 'projects'],
  audit: (workspaceId: string) => ['workspaces', workspaceId, 'audit'],
};

export const queryClient = new QueryClient({
  // If a session ends while the app is open, any request can be the first to
  // notice. Forget the user, and the app shows the login page.
  queryCache: new QueryCache({ onError: forgetUserIfLoggedOut }),
  mutationCache: new MutationCache({ onError: forgetUserIfLoggedOut }),
  defaultOptions: {
    queries: {
      // Try again after a network problem, but not when the API said no.
      retry: (failures, error) =>
        failures < 2 && !(error instanceof ApiError && error.status < 500),
    },
  },
});

function forgetUserIfLoggedOut(error: Error) {
  // A wrong password is also a 401, but then there is no user to forget.
  if (error instanceof ApiError && error.status === 401) forgetUser();
}

/** Removes everything the last user could see, so the next one never does. */
export function forgetUser() {
  queryClient.setQueryData(queryKeys.currentUser, null);
  queryClient.removeQueries({ queryKey: queryKeys.workspaces });
}

export function useCurrentUser() {
  return useQuery({ queryKey: queryKeys.currentUser, queryFn: getCurrentUser });
}

export function useWorkspaces() {
  return useQuery({ queryKey: queryKeys.workspaces, queryFn: getWorkspaces });
}

export function useMembers(workspaceId: string) {
  return useQuery({
    queryKey: queryKeys.members(workspaceId),
    queryFn: () => getMembers(workspaceId),
  });
}

export function useInvites(workspaceId: string) {
  return useQuery({
    queryKey: queryKeys.invites(workspaceId),
    queryFn: () => getInvites(workspaceId),
  });
}

export function useProjects(workspaceId: string) {
  return useQuery({
    queryKey: queryKeys.projects(workspaceId),
    queryFn: () => getProjects(workspaceId),
  });
}

/** Loads the history one page at a time. Each page says where the next one starts. */
export function useAudit(workspaceId: string) {
  return useInfiniteQuery({
    queryKey: queryKeys.audit(workspaceId),
    queryFn: ({ pageParam }) => getAuditPage(workspaceId, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });
}
