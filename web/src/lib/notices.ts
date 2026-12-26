import { can, type Risk, type TaskWarning } from '@driftline/shared';
import { readKey } from './chat';
import { formatShortDay } from './days';
import { useCurrentUser, useMentions, useProjects, useRisk, useSuggestions } from './queries';
import { remember, useRemembered } from './remember';
import { lateText } from './risk';
import { useWorkspace } from './shell';
import { titleOf } from './suggestions';
import { useToday } from './use-today';

export type Notice = {
  /** Different again when the news changes: "3 days late" after "2 days late". */
  key: string;
  kind: 'late' | 'due' | 'mention' | 'suggestion';
  title: string;
  text: string;
  to: string;
  isNew: boolean;
};

/**
 * What you have to know in this workspace: your tasks that are due or will be late,
 * projects that will be late if you manage them, messages that mention you, and what the
 * AI suggests for your tasks and projects.
 *
 * Nothing here is saved as a notification. It follows from the tasks and the chat, so
 * it goes away by itself when the reason is gone.
 */
export function useNotices() {
  const workspace = useWorkspace();
  const me = useCurrentUser().data;
  const today = useToday();
  const projects = useProjects(workspace.id).data ?? [];
  const risk = useRisk(workspace.id).data;
  const mentions = useMentions(workspace.id).data ?? [];
  const suggestions = useSuggestions(workspace.id).data?.pending ?? [];

  const seenKey = `driftline-seen-${workspace.id}-${me?.id}`;
  const [seenText, ...chatRead] = useRemembered([
    seenKey,
    ...projects.map((project) => readKey(project.id)),
  ]);
  const seen: string[] = JSON.parse(seenText ?? '[]');

  const addressOf = (projectId: string) => {
    const project = projects.find((item) => item.id === projectId);
    return project && `/w/${workspace.slug}/p/${project.slug}`;
  };
  const notices: Notice[] = [];
  function add(notice: Omit<Notice, 'isNew' | 'to'>, to: string | undefined, isRead = false) {
    // The list of projects may be a moment behind.
    if (to) notices.push({ ...notice, to, isNew: !isRead && !seen.includes(notice.key) });
  }

  for (const mention of mentions) {
    const place = projects.findIndex((project) => project.id === mention.projectId);
    const readUntil = chatRead[place];
    const address = addressOf(mention.projectId);
    add(
      {
        key: mention.id,
        kind: 'mention',
        title: `${mention.authorName} mentioned you in ${projects[place]?.name}`,
        text: mention.body,
      },
      address && `${address}/chat`,
      Boolean(readUntil && new Date(readUntil) >= mention.createdAt),
    );
  }
  for (const suggestion of suggestions) {
    const { projectId, task } = suggestion;
    const project = projects.find((item) => item.id === projectId);
    const isMine = task?.assigneeId === me?.id || project?.managerId === me?.id;
    // Who asked for a plan is looking at it already.
    if (!task || !isMine) continue;
    add(
      {
        key: suggestion.id,
        kind: 'suggestion',
        title: titleOf(suggestion),
        text:
          suggestion.kind === 'done'
            ? `The pull request “${suggestion.source}” was merged.`
            : `${suggestion.authorName}: ${suggestion.source ?? ''}`,
      },
      `/w/${workspace.slug}/suggestions`,
    );
  }
  for (const { projectId, daysLate, finishOn } of lateProjects(risk)) {
    const project = projects.find((item) => item.id === projectId);
    const isMine = project?.managerId === me?.id || can(workspace, 'projects.manage');
    if (!project || !isMine) continue;
    const address = addressOf(projectId);
    add(
      {
        key: `${projectId}/${daysLate}`,
        kind: 'late',
        title: `${project.name} will be ${lateText(daysLate)}`,
        text: `The last task will be finished on ${formatShortDay(finishOn)}.`,
      },
      address && `${address}/health`,
    );
  }
  for (const task of risk?.myTasks ?? []) {
    const address = addressOf(task.projectId);
    add(
      {
        key: `${task.id}/${task.dueOn}/${task.daysLate}`,
        kind: task.daysLate > 0 ? 'late' : 'due',
        title: task.title,
        text: aboutTask(task, today),
      },
      address && `${address}?task=${task.number}`,
    );
  }

  // New ones first. Otherwise the order stays as it is.
  notices.sort((one, other) => Number(other.isNew) - Number(one.isNew));
  return {
    notices,
    newCount: notices.filter((notice) => notice.isNew).length,
    /** Only remembers what is in the list now, so this never grows. */
    markSeen: () => remember(seenKey, JSON.stringify(notices.map((notice) => notice.key))),
  };
}

function lateProjects(risk: Risk | undefined) {
  return (risk?.projects ?? []).filter((project) => project.daysLate > 0);
}

function aboutTask({ dueOn, daysLate, because }: TaskWarning, today: string) {
  if (daysLate > 0) {
    const late = `Will be ${lateText(daysLate)}`;
    if (because) return `${late}, because of #${because.number} ${because.title}.`;
    return dueOn! < today ? `Was due on ${formatShortDay(dueOn!)}. ${late}.` : `${late}.`;
  }
  return dueOn === today ? 'Due today.' : `Due on ${formatShortDay(dueOn!)}.`;
}
