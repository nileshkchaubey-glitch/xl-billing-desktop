import type { KeyboardEvent } from 'react';

/** Goes to a field; the text of a box is selected, so typing replaces it. */
export function goToField(
  field: HTMLElement | null | undefined,
  options?: FocusOptions,
) {
  field?.focus(options);
  if (field instanceof HTMLInputElement) field.select();
}

/**
 * Enter goes on to the next field. A held key stays where it is, so it never
 * runs through the form to Save.
 */
export function onEnter(next: () => HTMLElement | null | undefined) {
  return (event: KeyboardEvent) => {
    if (
      event.key !== 'Enter' ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.nativeEvent.isComposing
    )
      return;
    event.preventDefault();
    if (!event.repeat) goToField(next());
  };
}

/** A held Enter that reached a Save button does not press it. */
export function ignoreHeldEnter(event: KeyboardEvent) {
  if (event.key === 'Enter' && event.repeat) event.preventDefault();
}
