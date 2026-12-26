const shortFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const dayFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

/** "2027-01-31" becomes "Jan 31, 2027", in the reader's own style. */
export function formatDay(day: string) {
  // With a time but no time zone, so it is this day wherever the reader is. Without
  // the time, JavaScript means midnight in London: still the day before in New York.
  return dayFormat.format(new Date(`${day}T00:00`));
}

/** "Jan 31", or with the year when it is far away. For places with little room. */
export function formatShortDay(day: string) {
  const date = new Date(`${day}T00:00`);
  const daysAway = Math.abs(date.getTime() - Date.now()) / 86_400_000;
  return daysAway < 180 ? shortFormat.format(date) : formatDay(day);
}

/** Today, or another moment, where the reader is, written like the days from the API: "2027-01-31". */
export function today(now = new Date()) {
  const twoDigits = (number: number) => String(number).padStart(2, '0');
  return `${now.getFullYear()}-${twoDigits(now.getMonth() + 1)}-${twoDigits(now.getDate())}`;
}
