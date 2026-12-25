import {
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type Ref,
  useEffect,
  useRef,
} from 'react';
import { ignoreHeldEnter } from '../../components/entryKeys';
import { Button } from '../../components/FormControls';
import { LastSaved } from '../../components/SaveMessages';

// Shared by Opening stock, Stock Count (#136) and Item costs (#243).

/**
 * Keeps the row in use above the sticky Save bar (WCAG 2.2, 2.4.11). Same idea
 * as `revealRow` on New Sale.
 */
export function revealAboveSaveBar(target: Element) {
  const row = target.closest('tr');
  const bar = document.querySelector('.opening-stock-actions');
  if (!row) return;
  const box = row.getBoundingClientRect();
  if (!box.height) return;
  const top = 8;
  const bottom =
    Math.min(
      window.innerHeight,
      bar?.getBoundingClientRect().top ?? window.innerHeight,
    ) - 8;
  if (box.top < top) window.scrollBy(0, box.top - top);
  else if (box.bottom > bottom)
    window.scrollBy(0, Math.min(box.top - top, box.bottom - bottom));
}

/** Enter alone moves to the next cell. */
export function isPlainEnter(event: ReactKeyboardEvent) {
  return (
    event.key === 'Enter' &&
    !event.altKey &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.shiftKey &&
    !event.nativeEvent.isComposing
  );
}

/** F8 / Ctrl+S save and Esc goes back, but not while a dialog is open. */
export function useStockKeys(save: () => void, back: () => void) {
  // No dependency list: the keys always use what is typed now.
  useEffect(() => {
    function keyboard(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing) return;
      const control =
        event.ctrlKey &&
        !event.altKey &&
        !event.metaKey &&
        event.key.toLowerCase() === 's';
      const f8 =
        event.key === 'F8' && !event.ctrlKey && !event.altKey && !event.metaKey;
      if (control) event.preventDefault();
      if (
        document.querySelector(
          '[role=dialog]:not([aria-modal="false"]), [role=alertdialog]',
        )
      )
        return;
      const target = event.target;
      const outside =
        target instanceof Element &&
        target !== document.body &&
        !target.closest('.stock-page');
      if (outside || event.repeat) return;
      if (control || f8) save();
      else if (event.key === 'Escape') back();
      else return;
      event.preventDefault();
    }
    window.addEventListener('keydown', keyboard);
    return () => window.removeEventListener('keydown', keyboard);
  });
}

/**
 * A save locks the fields, so the focus is lost. After a save it goes to the
 * first field; after a refused save, back to the field in use.
 */
export function useFocusAfterSave(saving: boolean, focusFirst: () => void) {
  const lastField = useRef<HTMLElement | null>(null);
  const justSaved = useRef(false);
  useEffect(() => {
    if (saving) return;
    if (justSaved.current) {
      justSaved.current = false;
      focusFirst();
    } else if (document.activeElement === document.body)
      lastField.current?.focus();
    // Only when a save ends.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saving]);
  return { lastField, justSaved };
}

export function StockSaveBar({
  className = '',
  error,
  lastSaved,
  keys,
  saveLabel,
  saving,
  saveRef,
  onSave,
  onBack,
  options,
  children,
}: {
  className?: string;
  error: string | null;
  lastSaved: string | null;
  keys: string;
  saveLabel: string;
  saving: boolean;
  saveRef: Ref<HTMLButtonElement>;
  onSave: () => void;
  onBack: () => void;
  /** Choices for this save, on their own line above the buttons. */
  options?: ReactNode;
  /** Counts and value of what is typed now. */
  children: ReactNode;
}) {
  return (
    <footer className={`opening-stock-actions ${className}`.trim()}>
      {error && <p role="alert">Not saved. {error}</p>}
      {options}
      <div className="stock-now">
        <LastSaved record={lastSaved} />
        {!lastSaved && (
          <p className="opening-stock-totals" aria-live="polite">
            {children}
          </p>
        )}
        <span className="stock-keys">{keys}</span>
      </div>
      <Button shortcut="Esc" disabled={saving} onClick={onBack}>
        Cancel
      </Button>
      <Button
        ref={saveRef}
        kind="main"
        shortcut="F8"
        aria-keyshortcuts="F8 Control+S"
        busyText={saving ? 'Saving…' : undefined}
        onKeyDown={ignoreHeldEnter}
        onClick={onSave}
      >
        {saveLabel}
      </Button>
    </footer>
  );
}
