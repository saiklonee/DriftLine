import type { ReactNode } from 'react';
import { can, type AuditEntry, type Role } from '@driftline/shared';
import { Avatar } from '../components/Avatar';
import { roleName } from '../components/RoleChip';
import { WorkspaceBar } from '../components/WorkspaceBar';
import { Button } from '../components/ui/Button';
import { FormError, LoadError } from '../components/ui/Messages';
import { useAudit, useMembers } from '../lib/queries';
import { formatDay } from '../lib/days';
import { useWorkspace } from '../lib/shell';

export function AuditPage() {
  const workspace = useWorkspace();
  return (
    <>
      <title>{`${workspace.name} audit log | Driftline`}</title>
      <WorkspaceBar path={[{ name: 'Audit log' }]} />
      <div className="mx-auto w-full max-w-3xl px-5 py-8 md:px-10 md:py-10">
        <h1 className="heading text-2xl">Audit log</h1>
        {can(workspace.role, 'audit.read') ? (
          <History workspaceId={workspace.id} />
        ) : (
          <p className="mt-2 text-muted">Only owners and admins can see the audit log.</p>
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
function describe({ action, before, after, memberName, projectName }: AuditEntry): ReactNode {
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
    case 'member.removed':
      return (
        <>
          removed <Strong>{memberName}</Strong>
        </>
      );
    case 'member.left':
      return <>left the workspace</>;
    case 'project.created':
      return (
        <>
          created the project <Strong>{after?.name}</Strong>
        </>
      );
    case 'project.changed':
      return (
        <>
          {after?.name !== undefined && (
            <>
              renamed the project from <Strong>{before?.name}</Strong> to{' '}
              <Strong>{after.name}</Strong>
              {after.dueOn !== undefined && ' and '}
            </>
          )}
          {after?.dueOn === null && (
            <>
              removed the due date of <Strong>{projectName}</Strong>
            </>
          )}
          {typeof after?.dueOn === 'string' && (
            <>
              set the due date of <Strong>{projectName}</Strong> to{' '}
              <Strong>{formatDay(after.dueOn)}</Strong>
            </>
          )}
        </>
      );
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
  }
}

function role(values: AuditEntry['before']) {
  return <Strong>{roleName(values?.role as Role)}</Strong>;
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
