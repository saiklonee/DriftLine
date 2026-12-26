import type { Project, ProjectWeek } from '@driftline/shared';
import { formatShortDay, today } from './days';
import { lateText } from './risk';
import { countText } from './suggestions';

/** The Monday of the week in which this day is, as "2027-01-04". */
export function mondayOf(day: string) {
  const date = new Date(`${day}T00:00`);
  // getDay counts from Sunday. This counts from Monday.
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  return today(date);
}

export function addWeeks(monday: string, weeks: number) {
  const date = new Date(`${monday}T00:00`);
  date.setDate(date.getDate() + weeks * 7);
  return today(date);
}

/** A long list is no summary. The rest is in the project itself. */
const MOST_LINES = 8;

type Line = { text: string; note?: string; to: string };
export type Fact = { name: string; lines: Line[]; moreCount: number };

/** What happened in one project, group by group. The page and "Copy as text" both use it. */
export function factsOf(week: ProjectWeek, isNow: boolean): Fact[] {
  const task = (item: { number: number; title: string }) => ({
    text: item.title,
    to: `?task=${item.number}`,
  });
  const by = (name: string | null) => name ?? undefined;
  const facts: { name: string; lines: Line[] }[] = [
    {
      name: 'Finished',
      lines: week.finished.map((item) => ({ ...task(item), note: by(item.assigneeName) })),
    },
    {
      name: 'Decided',
      lines: week.decisions.map(({ text, documentId }) => ({ text, to: `/docs/${documentId}` })),
    },
    {
      name: 'Moved',
      lines: week.moved.map((item) => ({
        ...task(item),
        note: `from ${formatShortDay(item.fromDay)} to ${formatShortDay(item.toDay)}`,
      })),
    },
    {
      name: isNow ? 'Will be late' : 'Late',
      lines: week.late.map((item) => ({
        ...task(item),
        note: [lateText(item.daysLate), item.assigneeName].filter(Boolean).join(', '),
      })),
    },
    {
      name: 'Due next',
      lines: week.next.map((item) => ({
        ...task(item),
        note: [formatShortDay(item.dueOn), item.assigneeName].filter(Boolean).join(', '),
      })),
    },
  ];
  return facts
    .filter(({ lines }) => lines.length > 0)
    .map(({ name, lines }) => ({
      name,
      lines: lines.slice(0, MOST_LINES),
      moreCount: Math.max(0, lines.length - MOST_LINES),
    }));
}

/** One sentence about all projects together. */
export function sumOf(weeks: ProjectWeek[]) {
  const count = (list: (week: ProjectWeek) => unknown[]) =>
    weeks.reduce((sum, week) => sum + list(week).length, 0);
  const added = weeks.reduce((sum, week) => sum + week.addedCount, 0);
  const finished = count((week) => week.finished);
  const decided = count((week) => week.decisions);
  const late = count((week) => week.late);
  const parts = [`${countText(finished)} finished`, `${added} added`];
  if (decided > 0) parts.push(`${countText(decided, 'decision')} made`);
  if (late > 0) parts.push(`${late} will be late`);
  return new Intl.ListFormat('en').format(parts);
}

/** The whole page for an email or a chat. */
export function weekAsText(name: string, weeks: ProjectWeek[], projects: Project[], isNow: boolean) {
  const sections = weeks.map((week) => {
    const project = projects.find((item) => item.id === week.projectId);
    const facts = factsOf(week, isNow).map(({ name: fact, lines, moreCount }) =>
      [
        `${fact}:`,
        ...lines.map(({ text, note }) => `- ${text}${note ? ` (${note})` : ''}`),
        ...(moreCount > 0 ? [`- and ${moreCount} more`] : []),
      ].join('\n'),
    );
    return [project?.name, ...facts].join('\n');
  });
  return [`${name}: ${sumOf(weeks)}.`, ...sections].join('\n\n');
}
