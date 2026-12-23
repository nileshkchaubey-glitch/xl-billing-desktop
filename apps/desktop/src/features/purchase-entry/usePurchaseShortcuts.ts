import { useEffect, type RefObject } from 'react';
import { goToField } from '../../components/entryKeys';

interface Options {
  /** andNew: F9 / Ctrl+Shift+S save and open a fresh form. */
  save: (andNew: boolean) => Promise<void>;
  /** Same as Cancel / Back; the app asks before discarding unsaved work. */
  onBack: () => void;
  saving: boolean;
  supplierInput: RefObject<HTMLInputElement | null>;
  /** A quick-create or keys dialog of this screen is open. */
  dialogOpen: boolean;
  setHelp: (open: boolean) => void;
}

const WORKSPACE = '.purchase-workspace';

/**
 * New Purchase keys (#98). Separate from New Sale's useInvoiceShortcuts so
 * sale keys never change: F2 Supplier, F4 Discount, F8 / Ctrl+S Save, F9 / Ctrl+Shift+S
 * Save & New, Esc closes a popup first and then goes back, ? shows the keys.
 * Alt+N (quick-create) lives in the lookups; Alt+Down in the Rate cell.
 */
export function usePurchaseShortcuts({
  save,
  onBack,
  saving,
  supplierInput,
  dialogOpen,
  setHelp,
}: Options) {
  useEffect(() => {
    function keyboard(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing) return;
      const key = event.key.toLowerCase();
      const control = event.ctrlKey && !event.altKey && !event.metaKey;
      const saveShortcut = control && key === 's';
      // Keep the browser's own Ctrl+S away even when a field has focus.
      if (saveShortcut) event.preventDefault();
      if (
        dialogOpen ||
        document.querySelector('[role=dialog]:not([aria-modal="false"])')
      )
        return;
      const target = event.target;
      const outside =
        target instanceof Element &&
        target !== document.body &&
        !target.closest(WORKSPACE);
      if (saveShortcut) {
        if (
          saving ||
          event.repeat ||
          outside ||
          (target instanceof Element &&
            target.closest('[role=combobox][aria-expanded=true]'))
        )
          return;
        void save(event.shiftKey);
      } else if (event.key === 'Escape') {
        // Open lists and the rate history take the first Escape.
        if (
          saving ||
          event.repeat ||
          outside ||
          (target instanceof Element &&
            target.closest(
              '[data-escape-layer], [role=combobox][aria-expanded=true]',
            ))
        )
          return;
        event.preventDefault();
        onBack();
      } else if (event.key === 'F2') {
        event.preventDefault();
        supplierInput.current?.focus();
      } else if (event.key === 'F4' && !event.altKey) {
        event.preventDefault();
        goToField(document.getElementById('purchase-discount'));
      } else if (event.key === 'F8' || event.key === 'F9') {
        event.preventDefault();
        if (!event.repeat && !saving) void save(event.key === 'F9');
      } else if (
        event.key === '?' &&
        !outside &&
        !(target instanceof HTMLInputElement) &&
        !(target instanceof HTMLTextAreaElement) &&
        !(target instanceof HTMLSelectElement)
      ) {
        event.preventDefault();
        setHelp(true);
      }
    }
    window.addEventListener('keydown', keyboard);
    return () => window.removeEventListener('keydown', keyboard);
  }, [save, onBack, saving, supplierInput, dialogOpen, setHelp]);
}
