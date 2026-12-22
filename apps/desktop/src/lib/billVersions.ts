import { displayDate, todayInIndia } from './money';

/** India date (YYYY-MM-DD) of a saved UTC time, like the Recycle Bin's deleted-on date. */
export function indiaDateOf(timestamp: string): string {
  const time = new Date(timestamp);
  return Number.isNaN(time.getTime())
    ? timestamp.slice(0, 10)
    : todayInIndia(time);
}

/** Saved time in India, for example "11/12/2026, 01:30 am". */
export function savedAt(timestamp: string): string {
  const time = new Date(timestamp);
  if (Number.isNaN(time.getTime())) return timestamp;
  const clock = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
  }).format(time);
  return `${displayDate(indiaDateOf(timestamp))}, ${clock}`;
}

/** What happened in one saved version of a bill, in plain words. */
export function revisionAction(action: string) {
  return action === 'SAVED' || action === 'ISSUED'
    ? 'Saved'
    : action === 'AMENDED'
      ? 'Edited'
      : action === 'CANCELLED'
        ? 'Cancelled'
        : action;
}
