import { parseDisplayDate, todayInIndia } from './money';

/**
 * The warning under a bill or payment date after today, for example a wrong
 * year. It never stops a save (owner's choice, #202). A Due date may be in the
 * future, so it has no warning.
 */
export function futureDateWarning(typed: string): string | undefined {
  try {
    return parseDisplayDate(typed.trim()) > todayInIndia()
      ? 'This date is in the future. Check it.'
      : undefined;
  } catch {
    return undefined;
  }
}
