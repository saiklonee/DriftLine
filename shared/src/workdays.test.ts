import { expect, it } from 'vitest';
import { addDays, addWorkdays, daysBetween, mondayFrom, nextWorkday, workdaysBetween } from './workdays.js';

// January 2027 starts on a Friday, so the 4th is a Monday and the 8th a Friday.

it.each([
  ['2027-01-04', 0, '2027-01-04'],
  ['2027-01-04', 4, '2027-01-08'],
  ['2027-01-08', 1, '2027-01-11'], // Friday to Monday
  ['2027-01-06', 10, '2027-01-20'],
  ['2027-01-09', 0, '2027-01-11'], // Saturday becomes Monday
  ['2027-01-10', 1, '2027-01-12'],
  ['2026-12-31', 1, '2027-01-01'],
  ['2028-02-28', 1, '2028-02-29'], // a leap year
])('%s plus %i working days is %s', (day, count, result) => {
  expect(addWorkdays(day, count)).toBe(result);
});

it.each([
  ['2027-01-07', '2027-01-08'],
  ['2027-01-08', '2027-01-11'],
  ['2027-01-09', '2027-01-11'],
  ['2027-01-10', '2027-01-11'],
])('the working day after %s is %s', (day, result) => {
  expect(nextWorkday(day)).toBe(result);
});

it.each([
  ['2027-01-04', '2027-01-04', 0],
  ['2027-01-04', '2027-01-08', 4],
  ['2027-01-08', '2027-01-11', 1],
  ['2027-01-08', '2027-01-10', 0], // only a weekend
  ['2027-01-04', '2028-01-03', 260],
])('from %s to %s are %i working days', (from, to, count) => {
  expect(workdaysBetween(from, to)).toBe(count);
});

it.each([
  ['2027-01-04', '2027-01-04'],
  ['2027-01-05', '2027-01-11'],
  ['2027-01-10', '2027-01-11'],
])('the Monday from %s on is %s', (day, result) => {
  expect(mondayFrom(day)).toBe(result);
});

it('gives the same as counting on a calendar, for every day of two years', () => {
  let day = '2027-01-01';
  let count = 0;
  for (let i = 0; i < 730; i += 1) {
    day = addDays(day, 1);
    const weekday = new Date(`${day}T00:00Z`).getUTCDay();
    if (weekday !== 0 && weekday !== 6) count += 1;
    expect(workdaysBetween('2027-01-01', day)).toBe(count);
    expect(daysBetween('2027-01-01', day)).toBe(i + 1);
  }
});
