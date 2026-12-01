/**
 * Formats a date for display. Date-only strings like 2018-10-26 are calendar
 * dates, not instants: parsing them with `new Date()` treats them as UTC
 * midnight, which shows as the previous day west of Greenwich.
 */
export function formatDate(value: string, options: Intl.DateTimeFormatOptions = { dateStyle: 'medium' }) {
  const dateOnly = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const date = dateOnly ? new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3])) : new Date(value);
  return date.toLocaleDateString(undefined, options);
}
