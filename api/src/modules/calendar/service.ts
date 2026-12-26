import { and, eq, isNull } from 'drizzle-orm';
import { forecastTasks, type CalendarSetting, type NewCalendar } from '@driftline/shared';
import { writeAudit } from '../../audit.js';
import { calendarFeeds, projects, workspaces } from '../../db/schema.js';
import { findCalendar, withWorkspace } from '../../db/withWorkspace.js';
import { HttpError } from '../../errors.js';
import { lockWorkspace, type Actor } from '../access.js';
import { findOpenTasks } from '../tasks/open-tasks.js';
import { hashToken, newToken } from '../token.js';
import { toCalendarFile, type CalendarDay } from './ics.js';

export async function readCalendarSetting(
  userId: string,
  workspaceId: string,
): Promise<CalendarSetting> {
  return withWorkspace(userId, workspaceId, async (tx) => {
    const [calendar] = await tx
      .select({ createdAt: calendarFeeds.createdAt })
      .from(calendarFeeds)
      .where(isMine(userId, workspaceId));
    return { createdAt: calendar?.createdAt ?? null };
  });
}

/** Returns the secret address. This is the only time anyone can see it. An old one stops. */
export async function createCalendar(actor: Actor, workspaceId: string): Promise<NewCalendar> {
  const token = newToken();
  await withWorkspace(actor.userId, workspaceId, async (tx) => {
    await lockWorkspace(tx, workspaceId);
    const link = { tokenHash: hashToken(token), createdAt: new Date() };
    await tx
      .insert(calendarFeeds)
      .values({ workspaceId, userId: actor.userId, ...link })
      .onConflictDoUpdate({ target: [calendarFeeds.workspaceId, calendarFeeds.userId], set: link });
    await writeAudit(tx, { ...aboutCalendar(actor, workspaceId), action: 'calendar.link_created' });
  });
  return { address: `${process.env.BETTER_AUTH_URL}/api/calendar/${token}.ics` };
}

export async function deleteCalendar(actor: Actor, workspaceId: string) {
  await withWorkspace(actor.userId, workspaceId, async (tx) => {
    await lockWorkspace(tx, workspaceId);
    const deleted = await tx
      .delete(calendarFeeds)
      .where(isMine(actor.userId, workspaceId))
      .returning({ userId: calendarFeeds.userId });
    if (deleted.length === 0) throw new HttpError(404, 'You have no calendar link.');
    await writeAudit(tx, { ...aboutCalendar(actor, workspaceId), action: 'calendar.link_removed' });
  });
}

/** The file that a calendar app reads: your open tasks, and the days projects are due. */
export async function readCalendar(token: string): Promise<string> {
  const calendar = await findCalendar(hashToken(token));
  if (!calendar) throw new HttpError(404, 'This calendar link does not work any more.');
  const { userId, workspaceId } = calendar;
  // Fails for someone who is no member any more, like every other request.
  const { workspace, open, due } = await withWorkspace(userId, workspaceId, async (tx) => ({
    workspace: await tx
      .select({ name: workspaces.name, slug: workspaces.slug })
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId)),
    open: await findOpenTasks(tx, workspaceId),
    due: await tx
      .select({ id: projects.id, name: projects.name, slug: projects.slug, dueOn: projects.dueOn })
      .from(projects)
      .where(and(eq(projects.workspaceId, workspaceId), isNull(projects.deletedAt))),
  }));

  const { name, slug } = workspace[0]!;
  const home = `${process.env.BETTER_AUTH_URL}/w/${slug}/p`;
  const projectOf = new Map(due.map((project) => [project.id, project]));
  const now = new Date();
  // All tasks, because yours can wait for the task of someone else.
  const forecasts = forecastTasks(open, now.toISOString().slice(0, 10));

  const days: CalendarDay[] = [];
  for (const task of open) {
    const project = projectOf.get(task.projectId);
    const hasDay = task.dueOn !== null || task.expectedOn !== null;
    if (!project || !hasDay || task.assigneeId !== userId) continue;
    const { finishOn, daysLate } = forecasts.get(task.id)!;
    const late = `${daysLate} ${daysLate === 1 ? 'day' : 'days'} late`;
    days.push({
      id: task.id,
      day: finishOn,
      title: daysLate > 0 ? `${task.title} (${late})` : task.title,
      about: `Task ${task.number} in ${project.name}${daysLate > 0 ? `. It was due on ${task.dueOn}.` : ''}`,
      url: `${home}/${project.slug}?task=${task.number}`,
    });
  }
  for (const project of due) {
    if (!project.dueOn) continue;
    days.push({
      id: project.id,
      day: project.dueOn,
      title: `${project.name} is due`,
      about: 'The whole project should be finished.',
      url: `${home}/${project.slug}`,
    });
  }
  return toCalendarFile(`${name} | Driftline`, days, now);
}

function isMine(userId: string, workspaceId: string) {
  return and(eq(calendarFeeds.workspaceId, workspaceId), eq(calendarFeeds.userId, userId));
}

function aboutCalendar(actor: Actor, workspaceId: string) {
  return {
    workspaceId,
    actorUserId: actor.userId,
    requestId: actor.requestId,
    entityType: 'calendar',
    entityId: actor.userId,
  };
}
