// Counting in working days, Monday to Friday. A day is text such as "2027-01-31", so it
// is the same day everywhere, and an earlier day is also an earlier text.

const DAY = 86_400_000;
// 1 January 1970 was a Thursday. Counting from the Monday before it, every week starts
// at a multiple of 7.
const toNumber = (day: string) => Date.parse(`${day}T00:00Z`) / DAY + 3;
const toDay = (number: number) => new Date((number - 3) * DAY).toISOString().slice(0, 10);

/** How many working days there were before this day, since that Monday. */
function workdaysBefore(number: number) {
  return Math.floor(number / 7) * 5 + Math.min(number % 7, 5);
}

/** Goes forward this many working days. 0 gives the day itself, or the Monday after a
    weekend. */
export function addWorkdays(day: string, count: number) {
  const target = workdaysBefore(toNumber(day)) + count;
  return toDay(Math.floor(target / 5) * 7 + (target % 5));
}

/** The first working day after this one. */
export function nextWorkday(day: string) {
  return addWorkdays(addDays(day, 1), 0);
}

/** The working days after `from`, up to and with `to`. Friday to Monday is 1. */
export function workdaysBetween(from: string, to: string) {
  return workdaysBefore(toNumber(to) + 1) - workdaysBefore(toNumber(from) + 1);
}

/** This day if it is a Monday, or else the next Monday. */
export function mondayFrom(day: string) {
  return toDay(Math.ceil(toNumber(day) / 7) * 7);
}

export function addDays(day: string, count: number) {
  return toDay(toNumber(day) + count);
}

/** All days count here, weekends too. */
export function daysBetween(from: string, to: string) {
  return toNumber(to) - toNumber(from);
}
