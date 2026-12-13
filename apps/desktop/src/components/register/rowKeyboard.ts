import type { KeyboardEvent, RefObject } from 'react';

/** Each body row marks one element (usually its open button) with this attribute. */
export const ROW_FOCUS = 'data-row-focus';

function rowTargets(table: HTMLTableElement | null): HTMLElement[] {
  return table
    ? Array.from(table.querySelectorAll<HTMLElement>(`tbody [${ROW_FOCUS}]`))
    : [];
}

/** Moves focus to the first row; used for ArrowDown from the search box. */
export function focusFirstRow(table: RefObject<HTMLTableElement | null>) {
  const first = rowTargets(table.current)[0];
  if (!first) return false;
  first.focus();
  return true;
}

/**
 * Keyboard for a register table: ↑ ↓ move between rows, Home and End jump,
 * Esc goes back to search. Enter opens the row through its focused button.
 */
export function registerRowKeys(
  table: RefObject<HTMLTableElement | null>,
  search?: RefObject<HTMLInputElement | null>,
) {
  return (event: KeyboardEvent<HTMLElement>) => {
    const target = event.target;
    if (!(target instanceof HTMLElement) || !target.hasAttribute(ROW_FOCUS))
      return;
    const targets = rowTargets(table.current);
    const index = targets.indexOf(target);
    if (index < 0) return;
    const next =
      event.key === 'ArrowDown'
        ? targets[index + 1]
        : event.key === 'ArrowUp'
          ? targets[index - 1]
          : event.key === 'Home'
            ? targets[0]
            : event.key === 'End'
              ? targets[targets.length - 1]
              : undefined;
    if (event.key === 'Escape' && search?.current) {
      event.preventDefault();
      search.current.focus();
      return;
    }
    if (event.key === 'ArrowUp' && index === 0 && search?.current) {
      event.preventDefault();
      search.current.focus();
      return;
    }
    if (!next) return;
    event.preventDefault();
    next.focus();
  };
}
