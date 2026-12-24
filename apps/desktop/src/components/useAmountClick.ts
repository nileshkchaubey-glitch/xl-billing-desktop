import { useEffect } from 'react';

/** Amounts, rates and quantities. Packs has other keys, so it is marked. */
const NUMBER_BOX = 'input[inputmode="decimal"], input[data-number-box]';

function numberBox(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return null;
  const box =
    target instanceof HTMLInputElement
      ? target
      : target.closest('label')?.control;
  return box instanceof HTMLInputElement &&
    box.matches(NUMBER_BOX) &&
    !box.disabled &&
    !box.readOnly
    ? box
    : null;
}

/**
 * The first click in an amount or quantity box selects the old number, so the
 * typed one replaces it: 20 typed into 0.00 is 20, never 200.00 (#235). After a
 * click or a typed digit in the same box, a click places the cursor as usual,
 * to correct one digit. App.tsx listens once for every such box.
 */
export function useAmountClick() {
  useEffect(() => {
    // The box that was clicked or typed in since it got the focus.
    let inUse: HTMLInputElement | null = null;
    let typed = false;
    function select(event: MouseEvent, box: HTMLInputElement) {
      // Without this the browser puts the cursor where the mouse is.
      event.preventDefault();
      box.focus({ preventScroll: true });
      box.select();
    }
    function onMouseDown(event: MouseEvent) {
      const box = numberBox(event.target);
      if (
        !box ||
        box !== event.target ||
        box === inUse ||
        event.button !== 0 ||
        event.shiftKey ||
        event.defaultPrevented
      )
        return;
      select(event, box);
      inUse = box;
    }
    // A click on the name of the box goes into the box too. The next click in
    // the box is still its first one.
    function onClick(event: MouseEvent) {
      const box = numberBox(event.target);
      if (!box || box === event.target || box === inUse) return;
      if (!event.defaultPrevented) select(event, box);
    }
    function onInput(event: Event) {
      inUse = numberBox(event.target);
      typed = true;
    }
    function onFocusOut() {
      // Another program is on top: a half-typed amount stays in use.
      if (typed && inUse && document.activeElement === inUse) return;
      inUse = null;
      typed = false;
    }
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('click', onClick);
    document.addEventListener('input', onInput);
    document.addEventListener('focusout', onFocusOut);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('click', onClick);
      document.removeEventListener('input', onInput);
      document.removeEventListener('focusout', onFocusOut);
    };
  }, []);
}
