import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Change, PersonHere, Workspace } from '@driftline/shared';
import { LiveContext, refreshChanged } from '../lib/live';
import { openLiveConnection } from '../lib/live-connection';
import { queryKeys } from '../lib/queries';

/** Short breaks are normal. Only mention one that lasts. */
const MENTION_AFTER = 3000;
/** Changes often come in groups. Wait a moment and ask for all of them once. */
const COLLECT_FOR = 60;

/** Keeps everything inside a workspace up to date while it is open. */
export function LiveProvider({ workspace, children }: { workspace: Workspace; children: ReactNode }) {
  const queryClient = useQueryClient();
  const [people, setPeople] = useState<PersonHere[]>([]);
  const [isReconnecting, setIsReconnecting] = useState(false);
  const connection = useRef<ReturnType<typeof openLiveConnection> | null>(null);
  const workspaceId = workspace.id;
  // Where to start listening. Later values are no reason to connect again.
  const startAt = useRef(workspace.lastChange);

  useEffect(() => {
    let mentionTimer: number | undefined;
    let collectTimer: number | undefined;
    let collected: Change[] = [];

    const opened = openLiveConnection(workspaceId, startAt.current, {
      onChanges(changes) {
        startAt.current = changes.at(-1)!.seq;
        collected.push(...changes);
        clearTimeout(collectTimer);
        collectTimer = window.setTimeout(() => {
          refreshChanged(queryClient, workspaceId, collected);
          collected = [];
        }, COLLECT_FOR);
      },
      onStartOver() {
        void queryClient.invalidateQueries({ queryKey: queryKeys.workspaces });
      },
      onPeople: setPeople,
      onConnected() {
        clearTimeout(mentionTimer);
        mentionTimer = undefined;
        setIsReconnecting(false);
      },
      onDropped() {
        mentionTimer ??= window.setTimeout(() => {
          setIsReconnecting(true);
          // Also finds out whether you still have access, or were logged out.
          void queryClient.invalidateQueries({ queryKey: queryKeys.workspaces, exact: true });
        }, MENTION_AFTER);
      },
    });
    connection.current = opened;
    return () => {
      clearTimeout(mentionTimer);
      clearTimeout(collectTimer);
      opened.close();
      connection.current = null;
    };
  }, [queryClient, workspaceId]);

  const showProject = useCallback((projectId: string | null) => {
    connection.current?.showProject(projectId);
  }, []);
  const live = useMemo(
    () => ({ people, isReconnecting, showProject }),
    [people, isReconnecting, showProject],
  );
  return <LiveContext value={live}>{children}</LiveContext>;
}
