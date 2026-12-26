import { expect, it } from 'vitest';
import { toCalendarFile } from './ics.js';

const now = new Date('2027-01-06T09:30:15.123Z');
const day = {
  id: 'one',
  day: '2027-01-31',
  title: 'Film',
  about: 'Task 1',
  url: 'https://app.test/w/a/p/b?task=1',
};

it('writes whole days, with the end on the day after', () => {
  expect(toCalendarFile('Acme', [day], now).split('\r\n')).toEqual([
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Driftline//Tasks//EN',
    'X-WR-CALNAME:Acme',
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
    'BEGIN:VEVENT',
    'UID:one@driftline',
    'DTSTAMP:20270106T093015Z',
    'DTSTART;VALUE=DATE:20270131',
    'DTEND;VALUE=DATE:20270201',
    'SUMMARY:Film',
    'DESCRIPTION:Task 1',
    'URL:https://app.test/w/a/p/b?task=1',
    'TRANSP:TRANSPARENT',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ]);
});

it('lets no title add lines of its own', () => {
  const title = 'Film\r\nEND:VEVENT\nATTENDEE:evil; a, b \\ c';
  const file = toCalendarFile('Acme', [{ ...day, title }], now);
  expect(file.replaceAll('\r\n ', '')).toContain(
    'SUMMARY:Film\\nEND:VEVENT\\nATTENDEE:evil\\; a\\, b \\\\ c\r\n',
  );
  expect(file.match(/^END:VEVENT/gm)).toHaveLength(1);
});

it('breaks long lines after 75 bytes, never inside a letter', () => {
  const title = 'ü😀'.repeat(60);
  const file = toCalendarFile('Acme', [{ ...day, title }], now);
  for (const line of file.split('\r\n')) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
  expect(file.replaceAll('\r\n ', '')).toContain(`SUMMARY:${title}\r\n`);
});
