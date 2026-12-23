/** Date and time of a save or a backup: 23/12/2026, 05:42 pm. */
export function displayTime(value: string | Date) {
  return new Date(value).toLocaleString('en-IN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
