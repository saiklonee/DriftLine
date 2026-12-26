const dayFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

/** "2027-01-31" becomes "Jan 31, 2027", in the reader's own style. */
export function formatDay(day: string) {
  // With a time but no time zone, so it is this day wherever the reader is. Without
  // the time, JavaScript means midnight in London: still the day before in New York.
  return dayFormat.format(new Date(`${day}T00:00`));
}
