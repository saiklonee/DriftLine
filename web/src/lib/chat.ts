import { useMutation, useMutationState, useQueryClient } from '@tanstack/react-query';
import type { NewMessage } from '@driftline/shared';
import { ApiError, sendMessage } from './api';
import { queryKeys } from './queries';
import { remember } from './remember';
import { useProject, useWorkspace } from './shell';

export type Unsent = NewMessage & { at: Date; hasFailed: boolean };

/**
 * Sends messages one after another, so they arrive in the order you wrote them. Without
 * a network they wait, and go out when it is back. `unsent` has the ones on their way.
 */
export function useSendMessage() {
  const workspace = useWorkspace();
  const project = useProject();
  const queryClient = useQueryClient();
  const mutationKey = ['send-message', project.id];

  const send = useMutation({
    mutationKey,
    scope: { id: mutationKey.join('/') },
    mutationFn: (message: NewMessage) => sendMessage(workspace.id, project.id, message),
    // Trying again is safe, because the message has its id already. The API adds it once.
    retry: (failures, error) => failures < 3 && !(error instanceof ApiError && error.status < 500),
    // Waits for the list, so the message does not disappear for a moment in between.
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.messages(workspace.id, project.id) }),
  });
  const unsent = useMutationState({
    filters: { mutationKey, predicate: ({ state }) => state.status !== 'success' },
    select: ({ state }): Unsent => ({
      ...(state.variables as NewMessage),
      at: new Date(state.submittedAt),
      hasFailed: state.status === 'error',
    }),
  });

  function forget(id: string) {
    const mutations = queryClient.getMutationCache();
    const failed = mutations
      .findAll({ mutationKey, status: 'error' })
      .find(({ state }) => (state.variables as NewMessage).id === id);
    if (failed) mutations.remove(failed);
  }

  return {
    unsent,
    send: (body: string) => send.mutate({ id: crypto.randomUUID(), body }),
    sendAgain({ id, body }: Unsent) {
      forget(id);
      send.mutate({ id, body });
    },
    forget,
  };
}

// What you have read is remembered in this browser only.
export const readKey = (projectId: string) => `driftline-read-${projectId}`;

export function markRead(projectId: string, lastMessageAt: Date) {
  remember(readKey(projectId), lastMessageAt.toISOString());
}

export function hasUnread(projectId: string, lastMessageAt: Date | null) {
  if (!lastMessageAt) return false;
  const readUntil = localStorage.getItem(readKey(projectId));
  return !readUntil || new Date(readUntil) < lastMessageAt;
}
