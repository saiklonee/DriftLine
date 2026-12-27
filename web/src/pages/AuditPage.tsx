import { Fragment, type ReactNode } from 'react';
import {
  can,
  type AuditEntry,
  type MergedPullRequest,
  type Power,
  type Role,
  type SuggestionKind,
  type TaskStatus,
} from '@driftline/shared';
import { Avatar } from '../components/Avatar';
import { WorkspaceBar } from '../components/WorkspaceBar';
import { Button } from '../components/ui/Button';
import { FormError, LoadError } from '../components/ui/Messages';
import { useAudit, useMembers } from '../lib/queries';
import { formatDay } from '../lib/days';
import { powersInWords, roleName } from '../lib/roles';
import { useWorkspace } from '../lib/shell';
import { countText, pullRequestName } from '../lib/suggestions';
import { statusName } from '../lib/tasks';

export function AuditPage() {
  const workspace = useWorkspace();
  return (
    <>
      <title>{`${workspace.name} audit log | Driftline`}</title>
      <WorkspaceBar path={[{ name: 'Audit log' }]} />
      <div className="mx-auto w-full max-w-3xl px-5 py-8 md:px-10 md:py-10">
        <h1 className="heading text-2xl">Audit log</h1>
        {can(workspace, 'audit.read') ? (
          <History workspaceId={workspace.id} />
        ) : (
          <p className="mt-2 text-muted">Your role does not let you see the audit log.</p>
        )}
      </div>
    </>
  );
}

function History({ workspaceId }: { workspaceId: string }) {
  const audit = useAudit(workspaceId);
  // People who left are not in this list any more. They get their initials.
  const members = useMembers(workspaceId).data ?? [];
  const photos = new Map(members.map((member) => [member.userId, member.image]));
  const entries = audit.data?.pages.flatMap((page) => page.entries) ?? [];

  return (
    <>
      <p className="mt-2 text-muted">
        Every change in this workspace. Nobody can edit or delete an entry.
      </p>
      {audit.isPending && <LoadingEntries />}
      {audit.isError && entries.length === 0 && (
        <LoadError error={audit.error} onRetry={() => void audit.refetch()} />
      )}
      {groupByDay(entries).map(([day, entriesOfDay]) => (
        <section key={day} className="mt-8">
          <h2 className="text-[13px] font-medium text-muted">{day}</h2>
          <ol className="mt-2 divide-y divide-line border-y border-line">
            {entriesOfDay.map((entry) => (
              <Entry key={entry.id} entry={entry} photo={photos.get(entry.actorId)} />
            ))}
          </ol>
        </section>
      ))}
      {audit.hasNextPage && (
        <div className="mt-6 flex flex-col items-center gap-3">
          <FormError error={audit.error} />
          <Button
            look="quiet"
            isBusy={audit.isFetchingNextPage}
            onClick={() => void audit.fetchNextPage()}
          >
            {audit.isFetchingNextPage ? 'Loading…' : 'Show older'}
          </Button>
        </div>
      )}
    </>
  );
}

const timeFormat = new Intl.DateTimeFormat(undefined, { timeStyle: 'short' });
const dayFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'full' });

function Entry({ entry, photo }: { entry: AuditEntry; photo?: string | null }) {
  return (
    <li className="flex items-center gap-3 py-3">
      <Avatar name={entry.actorName} image={photo} />
      <p className="min-w-0 flex-1 leading-relaxed wrap-anywhere text-muted">
        <Strong>{entry.actorName}</Strong> {describe(entry)}
      </p>
      <time dateTime={entry.createdAt.toISOString()} className="shrink-0 text-[13px] text-muted">
        {timeFormat.format(entry.createdAt)}
      </time>
    </li>
  );
}

/** Finishes the sentence that starts with the person's name. */
function describe(entry: AuditEntry): ReactNode {
  const { action, before, after, memberName, projectName, taskTitle, documentTitle } = entry;
  const task = <Strong>{taskTitle}</Strong>;
  const document = <Strong>{documentTitle ?? 'a document'}</Strong>;
  switch (action) {
    case 'workspace.created':
      return (
        <>
          created the workspace <Strong>{after?.name}</Strong>
        </>
      );
    case 'workspace.renamed':
      return (
        <>
          renamed the workspace from <Strong>{before?.name}</Strong> to{' '}
          <Strong>{after?.name}</Strong>
        </>
      );
    case 'workspace.logo_changed':
      return after?.hasLogo ? 'changed the workspace logo' : 'removed the workspace logo';
    case 'workspace.ai_changed':
      return after?.isAiEnabled
        ? 'turned on the AI, which reads the project chats'
        : 'turned off the AI';
    case 'workspace.deleted':
      return <>deleted the workspace</>;
    case 'invite.created':
      return (
        <>
          invited <Strong>{after?.email}</Strong> as {role(after)}
        </>
      );
    case 'invite.revoked':
      return (
        <>
          cancelled the invite for <Strong>{before?.email}</Strong>
        </>
      );
    case 'member.joined':
      return <>joined as {role(after)}</>;
    case 'member.role_changed':
      return (
        <>
          changed the role of <Strong>{memberName}</Strong> from {role(before)} to {role(after)}
        </>
      );
    case 'member.job_title_changed':
      return after?.jobTitle ? (
        <>
          set the job title of <Strong>{memberName}</Strong> to <Strong>{after.jobTitle}</Strong>
        </>
      ) : (
        <>
          removed the job title of <Strong>{memberName}</Strong>
        </>
      );
    case 'member.removed':
      return (
        <>
          removed <Strong>{memberName}</Strong>
        </>
      );
    case 'member.left':
      return <>left the workspace</>;
    case 'role.created':
      return (
        <>
          made the role <Strong>{after?.name}</Strong>. {powersInWords(after?.powers as Power[])}
        </>
      );
    case 'role.changed':
      return (
        <>
          changed the role <Strong>{before?.name}</Strong>
          {before?.name !== after?.name && (
            <>
              {' '}
              to <Strong>{after?.name}</Strong>
            </>
          )}
          . {powersInWords(after?.powers as Power[])}
        </>
      );
    case 'role.deleted':
      return (
        <>
          deleted the role <Strong>{before?.name}</Strong>
        </>
      );
    case 'project.created':
      return (
        <>
          created the project <Strong>{after?.name}</Strong>
        </>
      );
    case 'project.changed':
      return projectChange(projectName, before, after);
    case 'project.image_changed':
      return (
        <>
          {after?.hasImage ? 'changed' : 'removed'} the picture of <Strong>{projectName}</Strong>
        </>
      );
    case 'project.deleted':
      return (
        <>
          deleted the project <Strong>{projectName}</Strong>
        </>
      );
    case 'task.created':
      return (
        <>
          added the task {task} to <Strong>{projectName}</Strong>
        </>
      );
    case 'task.changed':
      return taskChange(task, before, after);
    case 'task.moved':
      return before?.status === after?.status ? (
        <>
          changed the order of {task} in <Strong>{projectName}</Strong>
        </>
      ) : (
        <>
          moved {task} to <Strong>{statusName[after?.status as TaskStatus]}</Strong>
        </>
      );
    case 'task.deleted':
      return (
        <>
          deleted the task {task} from <Strong>{projectName}</Strong>
        </>
      );
    case 'task.dependency_added':
      return (
        <>
          made {task} wait for <Strong>{after?.title}</Strong>
        </>
      );
    case 'task.dependency_removed':
      return (
        <>
          made {task} stop waiting for <Strong>{before?.title}</Strong>
        </>
      );
    case 'comment.created':
      return <>commented on {task}</>;
    case 'comment.edited':
      return <>edited a comment on {task}</>;
    case 'comment.deleted':
      return <>deleted a comment on {task}</>;
    case 'message.sent':
      return (
        <>
          wrote in the chat of <Strong>{projectName}</Strong>
        </>
      );
    case 'message.deleted':
      return (
        <>
          deleted a message in the chat of <Strong>{projectName}</Strong>
        </>
      );
    case 'document.created':
      return (
        <>
          {after?.kind === 'meeting'
            ? 'added the meeting'
            : after?.kind === 'file'
              ? 'uploaded the file'
              : 'wrote the document'}{' '}
          {document} in{' '}
          <Strong>{projectName}</Strong>
        </>
      );
    case 'document.changed':
      return <>changed the document {document}</>;
    case 'document.deleted':
      return <>deleted the document {document}</>;
    case 'document.moved':
      return after?.folder ? (
        <>
          moved {document} into the folder <Strong>{String(after.folder)}</Strong>
        </>
      ) : (
        <>
          took {document} out of the folder <Strong>{String(before?.folder)}</Strong>
        </>
      );
    case 'folder.created':
      return (
        <>
          made the folder <Strong>{String(after?.name)}</Strong> in <Strong>{projectName}</Strong>
        </>
      );
    case 'folder.renamed':
      return (
        <>
          renamed the folder <Strong>{String(before?.name)}</Strong> to{' '}
          <Strong>{String(after?.name)}</Strong>
        </>
      );
    case 'folder.deleted':
      return (
        <>
          deleted the folder <Strong>{String(before?.name)}</Strong> in{' '}
          <Strong>{projectName}</Strong>
        </>
      );
    case 'decision.made':
      return <>saved a decision from {document}</>;
    case 'decision.deleted':
      return <>deleted a decision from {document}</>;
    case 'github.connected':
      return (
        <>
          started to connect <Strong>{projectName}</Strong> with GitHub
        </>
      );
    case 'github.confirmed':
      return (
        <>
          connected <Strong>{projectName}</Strong> with <Strong>{after?.repository}</Strong> on
          GitHub
        </>
      );
    case 'github.disconnected':
      return (
        <>
          disconnected <Strong>{projectName}</Strong> from GitHub
        </>
      );
    // GitHub itself is no member. It acts for the person who connected the project.
    case 'pull_request.changed':
      return (
        <>
          got news from GitHub about {task}: {pullRequest(after)} is{' '}
          <Strong>{after?.state === 'draft' ? 'a draft' : after?.state}</Strong>
        </>
      );
    case 'pull_request.unlinked':
      return (
        <>
          got news from GitHub: {pullRequest(before)} is not about {task} any more
        </>
      );
    case 'calendar.link_created':
      return <>made a calendar link for their own tasks</>;
    case 'calendar.link_removed':
      return <>removed their calendar link</>;
    case 'suggestion.created':
      return (
        <>
          got a suggestion from {suggester(after)} in <Strong>{projectName}</Strong>:{' '}
          {suggestion(task, after)}
        </>
      );
    case 'suggestion.approved':
      return (
        <>
          approved a suggestion from {suggester(after)}: {suggestion(task, after)}
        </>
      );
    case 'suggestion.refused':
      return (
        <>
          dismissed a suggestion from {suggester(before)} in <Strong>{projectName}</Strong>
        </>
      );
    case 'suggestion.replaced':
      return (
        <>
          replaced a suggestion from {suggester(before)} in <Strong>{projectName}</Strong> with a
          newer one
        </>
      );
    case 'suggestion.withdrawn':
      return (
        <>
          closed a suggestion from {suggester(before)} in <Strong>{projectName}</Strong>, by
          deleting what it was about
        </>
      );
  }
}

function suggester(values: AuditEntry['after']) {
  if (values?.app) return String(values.app);
  return values?.kind === 'done' ? 'GitHub' : 'the AI';
}

function pullRequest(values: AuditEntry['after']) {
  return <Strong>{pullRequestName(values as MergedPullRequest)}</Strong>;
}

function suggestion(task: ReactNode, after: AuditEntry['after']): ReactNode {
  switch (after?.kind as SuggestionKind) {
    case 'delay':
      return (
        <>
          {task} will be finished on <Strong>{formatDay(after!.expectedOn as string)}</Strong>
        </>
      );
    case 'blocker':
      return <>{task} waits for another task</>;
    case 'plan':
      return (
        <>
          a plan with <Strong>{countText(after!.taskCount as number)}</Strong>
        </>
      );
    case 'meeting':
      return (
        <>
          <Strong>{countText(after!.decisionCount as number, 'decision')}</Strong> and{' '}
          <Strong>{countText(after!.taskCount as number)}</Strong> from a meeting
        </>
      );
    case 'done':
      return (
        <>
          {task} is done, because {pullRequest(after)} was merged
        </>
      );
  }
}

/** One sentence part for every field that changed. */
function projectChange(
  projectName: string | null,
  before: AuditEntry['before'],
  after: AuditEntry['after'],
): ReactNode {
  const project = <Strong>{projectName}</Strong>;
  const parts: ReactNode[] = [];
  if (after?.name !== undefined) {
    parts.push(
      <>
        renamed the project from <Strong>{before?.name}</Strong> to <Strong>{after.name}</Strong>
      </>,
    );
  }
  if (after?.dueOn !== undefined) parts.push(dayChange('due', project, after.dueOn));
  if (after?.managerId !== undefined) {
    parts.push(
      after.manager ? (
        <>
          made <Strong>{after.manager}</Strong> the project manager of {project}
        </>
      ) : (
        <>
          removed <Strong>{before?.manager}</Strong> as project manager of {project}
        </>
      ),
    );
  }
  return parts.map((part, index) => (
    <Fragment key={index}>
      {index > 0 && ' and '}
      {part}
    </Fragment>
  ));
}

/** One sentence part for every field that changed. After the first, the task is "it". */
function taskChange(
  task: ReactNode,
  before: AuditEntry['before'],
  after: AuditEntry['after'],
): ReactNode {
  const parts: ((task: ReactNode) => ReactNode)[] = [];
  if (after?.title !== undefined) parts.push((it) => <>changed the title of {it}</>);
  if (after?.description !== undefined) parts.push((it) => <>changed the description of {it}</>);
  if (after?.startOn !== undefined) parts.push((it) => dayChange('start', it, after.startOn));
  if (after?.dueOn !== undefined) parts.push((it) => dayChange('due', it, after.dueOn));
  if (after?.expectedOn !== undefined) {
    parts.push((it) => dayChange('expected finish', it, after.expectedOn));
  }
  if (after?.assigneeId !== undefined) {
    parts.push((it) =>
      after.assignee ? (
        <>
          assigned {it} to <Strong>{after.assignee}</Strong>
        </>
      ) : (
        <>
          took <Strong>{before?.assignee}</Strong> off {it}
        </>
      ),
    );
  }
  return parts.map((part, index) => (
    <Fragment key={index}>
      {index > 0 && ' and '}
      {part(index === 0 ? task : 'it')}
    </Fragment>
  ));
}

function dayChange(name: string, task: ReactNode, day: unknown) {
  if (typeof day !== 'string') {
    return (
      <>
        removed the {name} date of {task}
      </>
    );
  }
  return (
    <>
      set the {name} date of {task} to <Strong>{formatDay(day)}</Strong>
    </>
  );
}

/** A custom role is saved by name, because it can be renamed or deleted later. */
function role(values: AuditEntry['before']) {
  const name = values?.customRole ?? roleName({ role: values?.role as Role, customRole: null });
  return <Strong>{name}</Strong>;
}

function Strong({ children }: { children: unknown }) {
  return <span className="font-medium text-ink">{String(children)}</span>;
}

/** The entries arrive newest first, so each day is one unbroken stretch. */
function groupByDay(entries: AuditEntry[]) {
  const days = new Map<string, AuditEntry[]>();
  for (const entry of entries) {
    const day = dayFormat.format(entry.createdAt);
    days.set(day, [...(days.get(day) ?? []), entry]);
  }
  return [...days];
}

function LoadingEntries() {
  return (
    <div role="status" className="mt-8 divide-y divide-line border-y border-line">
      <span className="sr-only">Loading the audit log</span>
      {[1, 2, 3, 4].map((number) => (
        <div key={number} className="flex animate-pulse items-center gap-3 py-3">
          <div className="size-8 rounded-full bg-hover" />
          <div className="h-3.5 w-60 rounded bg-hover" />
        </div>
      ))}
    </div>
  );
}
