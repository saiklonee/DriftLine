import {
  MutationCache,
  QueryCache,
  QueryClient,
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
} from '@tanstack/react-query';
import {
  ApiError,
  getAuditPage,
  getComments,
  getCurrentUser,
  getInvites,
  getMembers,
  getMessages,
  getProjects,
  getTasks,
  getWorkspaces,
  searchTasks,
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
  tasks: (workspaceId: string, projectId: string) => ['workspaces', workspaceId, 'tasks', projectId],
  foundTasks: (workspaceId: string, text: string) => ['workspaces', workspaceId, 'found', text],
  comments: (workspaceId: string, taskId: string) => [
    'workspaces',
    workspaceId,
    'comments',
    taskId,
  ],
  messages: (workspaceId: string, projectId: string) => [
    'workspaces',
    workspaceId,
    'messages',
    projectId,
  ],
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

/** Every task of a project, in the order of the board. */
export function useTasks(workspaceId: string, projectId: string) {
  return useQuery({
    queryKey: queryKeys.tasks(workspaceId, projectId),
    queryFn: () => getTasks(workspaceId, projectId),
  });
}

export function useFoundTasks(workspaceId: string, text: string) {
  return useQuery({
    queryKey: queryKeys.foundTasks(workspaceId, text),
    queryFn: () => searchTasks(workspaceId, text),
    enabled: text !== '',
    // Shows the last results until the new ones are there, instead of jumping.
    placeholderData: keepPreviousData,
  });
}

export function useComments(workspaceId: string, taskId: string) {
  return useQuery({
    queryKey: queryKeys.comments(workspaceId, taskId),
    queryFn: () => getComments(workspaceId, taskId),
  });
}

/** The chat, newest first, one page at a time. */
export function useMessages(workspaceId: string, projectId: string) {
  return useInfiniteQuery({
    queryKey: queryKeys.messages(workspaceId, projectId),
    queryFn: ({ pageParam }) => getMessages(workspaceId, projectId, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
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
