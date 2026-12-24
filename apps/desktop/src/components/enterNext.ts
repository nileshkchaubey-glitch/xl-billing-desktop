import type { KeyboardEvent } from 'react';

/**
 * Enter goes to the next field. Only F8, Ctrl+S and the button save. A held
 * Enter stays where it is, so it never runs through the form and presses Save
 * (#231).
 */
export function enterNext(event: KeyboardEvent<HTMLFormElement>) {
  if (
    event.key !== 'Enter' ||
    event.defaultPrevented ||
    !(event.target instanceof HTMLElement) ||
    !event.target.matches('input, select, button[type="submit"]')
  )
    return;
  if (event.repeat) return event.preventDefault();
  // One Enter on the Save button presses it.
  if (event.target.matches('button')) return;
  event.preventDefault();
  const fields = [
    ...event.currentTarget.querySelectorAll<HTMLElement>(
      'input, select, button[type="submit"]',
    ),
  ];
  const next = fields[fields.indexOf(event.target) + 1];
  next?.focus();
  if (next instanceof HTMLInputElement) next.select();
}
