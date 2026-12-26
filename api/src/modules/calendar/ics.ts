import { addDays } from '@driftline/shared';

// Writes a calendar file (iCalendar, RFC 5545). Google Calendar, Outlook and Apple Calendar
// all read it. We only need whole days, so this is easier than a library.

export type CalendarDay = {
  /** Always the same for the same thing, so the calendar moves it instead of adding a second. */
  id: string;
  day: string;
  title: string;
  about: string;
  url: string;
};

export function toCalendarFile(name: string, days: CalendarDay[], now: Date): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Driftline//Tasks//EN',
    `X-WR-CALNAME:${escape(name)}`,
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
    ...days.flatMap(({ id, day, title, about, url }) => [
      'BEGIN:VEVENT',
      `UID:${id}@driftline`,
      `DTSTAMP:${now.toISOString().replace(/[-:]|\.\d+/g, '')}`,
      `DTSTART;VALUE=DATE:${compact(day)}`,
      // The end is the first day that does not belong to it any more.
      `DTEND;VALUE=DATE:${compact(addDays(day, 1))}`,
      `SUMMARY:${escape(title)}`,
      `DESCRIPTION:${escape(about)}`,
      `URL:${url}`,
      // You are not busy all day because something is due.
      'TRANSP:TRANSPARENT',
      'END:VEVENT',
    ]),
    'END:VCALENDAR',
  ];
  return lines.map(fold).join('\r\n') + '\r\n';
}

const compact = (day: string) => day.replaceAll('-', '');

/** A title with a line break could otherwise add lines of its own to the file. */
function escape(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/[,;]/g, (sign) => `\\${sign}`)
    .replace(/\r\n|\r|\n/g, '\\n');
}

/** A line has at most 75 bytes. The rest goes on in the next one, after a space. */
function fold(line: string): string {
  let folded = '';
  let size = 0;
  for (const letter of line) {
    const bytes = Buffer.byteLength(letter);
    if (size + bytes > 75) {
      folded += '\r\n ';
      size = 1;
    }
    folded += letter;
    size += bytes;
  }
  return folded;
}
