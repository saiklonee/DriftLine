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
  getCalendar,
  getComments,
  getConnections,
  getCurrentUser,
  getDocument,
  getDocuments,
  getFeatures,
  getFolders,
  getGithub,
  getInvites,
  getMembers,
  getMentions,
  getMessages,
  getProjects,
  getPullRequests,
  getRisk,
  getRoles,
  getSimilarTasks,
  getSuggestions,
  getTasks,
  getWeek,
  getWorkspaces,
  search,
  searchTasks,
} from './api';
import { useToday } from './use-today';

// TanStack Query keeps answers from the API in memory, under these names.
export const queryKeys = {
  features: ['features'],
  currentUser: ['current-user'],
  connections: ['connections'],
  workspaces: ['workspaces'],
  // These start with 'workspaces' too, so refreshing or forgetting that key also
  // refreshes or forgets everything inside every workspace.
  members: (workspaceId: string) => ['workspaces', workspaceId, 'members'],
  roles: (workspaceId: string) => ['workspaces', workspaceId, 'roles'],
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
  github: (workspaceId: string) => ['workspaces', workspaceId, 'github'],
  pullRequests: (workspaceId: string, taskId: string) => [
    'workspaces',
    workspaceId,
    'pull-requests',
    taskId,
  ],
  calendar: (workspaceId: string) => ['workspaces', workspaceId, 'calendar'],
  messages: (workspaceId: string, projectId: string) => [
    'workspaces',
    workspaceId,
    'messages',
    projectId,
  ],
  mentions: (workspaceId: string) => ['workspaces', workspaceId, 'mentions'],
  suggestions: (workspaceId: string) => ['workspaces', workspaceId, 'suggestions'],
  // All documents and the list of each project. Together, because a change of one shows in both.
  documents: (workspaceId: string) => ['workspaces', workspaceId, 'documents'],
  search: (workspaceId: string) => ['workspaces', workspaceId, 'search'],
  similar: (workspaceId: string) => ['workspaces', workspaceId, 'similar'],
  week: (workspaceId: string) => ['workspaces', workspaceId, 'week'],
  risk: (workspaceId: string) => ['workspaces', workspaceId, 'risk'],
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

/** What this server can do. It only changes with a new deployment. */
export function useFeatures() {
  return useQuery({ queryKey: queryKeys.features, queryFn: getFeatures, staleTime: Infinity });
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

export function useRoles(workspaceId: string) {
  return useQuery({ queryKey: queryKeys.roles(workspaceId), queryFn: () => getRoles(workspaceId) });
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

/** How all projects are doing. A new day is a new question, so it is part of the name. */
export function useRisk(workspaceId: string) {
  const today = useToday();
  return useQuery({
    queryKey: [...queryKeys.risk(workspaceId), today],
    queryFn: () => getRisk(workspaceId, today),
    placeholderData: keepPreviousData,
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

/** The connection of a project. Only for people who may change it. */
export function useGithub(workspaceId: string, projectId: string) {
  return useQuery({
    queryKey: [...queryKeys.github(workspaceId), projectId],
    queryFn: () => getGithub(workspaceId, projectId),
  });
}

export function usePullRequests(workspaceId: string, taskId: string) {
  return useQuery({
    queryKey: queryKeys.pullRequests(workspaceId, taskId),
    queryFn: () => getPullRequests(workspaceId, taskId),
  });
}

export function useConnections(isOpen: boolean) {
  return useQuery({ queryKey: queryKeys.connections, queryFn: getConnections, enabled: isOpen });
}

export function useCalendar(workspaceId: string) {
  return useQuery({
    queryKey: queryKeys.calendar(workspaceId),
    queryFn: () => getCalendar(workspaceId),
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

export function useMentions(workspaceId: string) {
  return useQuery({
    queryKey: queryKeys.mentions(workspaceId),
    queryFn: () => getMentions(workspaceId),
  });
}

export function useSuggestions(workspaceId: string) {
  return useQuery({
    queryKey: queryKeys.suggestions(workspaceId),
    queryFn: () => getSuggestions(workspaceId),
  });
}

export function useDocuments(workspaceId: string, projectId: string) {
  return useQuery({
    queryKey: [...queryKeys.documents(workspaceId), 'of-project', projectId],
    queryFn: () => getDocuments(workspaceId, projectId),
  });
}

export function useFolders(workspaceId: string, projectId: string) {
  return useQuery({
    queryKey: [...queryKeys.documents(workspaceId), 'folders', projectId],
    queryFn: () => getFolders(workspaceId, projectId),
  });
}

export function useDocument(workspaceId: string, documentId: string) {
  return useQuery({
    queryKey: [...queryKeys.documents(workspaceId), documentId],
    queryFn: () => getDocument(workspaceId, documentId),
  });
}

/** Everything in the workspace that is about this text. */
export function useSearch(workspaceId: string, text: string) {
  return useQuery({
    queryKey: [...queryKeys.search(workspaceId), text],
    queryFn: () => search(workspaceId, text),
    enabled: text.length >= 2,
    placeholderData: keepPreviousData,
  });
}

export function useSimilarTasks(workspaceId: string, projectId: string, title: string) {
  return useQuery({
    queryKey: [...queryKeys.similar(workspaceId), projectId, title],
    queryFn: () => getSimilarTasks(workspaceId, projectId, title),
    enabled: title.length >= 3,
  });
}

export function useWeek(workspaceId: string, from: Date, to: Date) {
  const today = useToday();
  return useQuery({
    queryKey: [...queryKeys.week(workspaceId), from.toISOString(), today],
    queryFn: () => getWeek(workspaceId, from, to, today),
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
