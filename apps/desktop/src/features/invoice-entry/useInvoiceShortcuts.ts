import { goToField } from '../../components/entryKeys';
import { useEffect, type RefObject } from 'react';

interface Options {
  save: (print: boolean) => Promise<void>;
  onPrint: () => void;
  // Same as the Cancel / Back button; the parent asks before discarding.
  onBack: () => void;
  editing: boolean;
  saving: boolean;
  partyInput: RefObject<HTMLInputElement | null>;
  partyDialog: boolean;
  itemDialog: boolean;
  help: boolean;
  setHelp: (open: boolean) => void;
}

export function useInvoiceShortcuts({
  save,
  onPrint,
  onBack,
  editing,
  saving,
  partyInput,
  partyDialog,
  itemDialog,
  help,
  setHelp,
}: Options) {
  useEffect(() => {
    function keyboard(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing) return;

      const key = event.key.toLowerCase();
      const control = event.ctrlKey && !event.altKey && !event.metaKey;
      const saveShortcut = control && key === 's';
      const printShortcut = control && key === 'p' && !event.shiftKey;
      // Consume the browser accelerators even when the current field owns focus.
      if (saveShortcut || printShortcut) event.preventDefault();

      if (
        partyDialog ||
        itemDialog ||
        help ||
        document.querySelector('[role=dialog]:not([aria-modal="false"])')
      )
        return;

      if (saveShortcut || printShortcut) {
        const target = event.target;
        if (
          saving ||
          event.repeat ||
          (target instanceof Element &&
            target !== document.body &&
            (!target.closest('.invoice-workspace') ||
              target.closest('[role=combobox][aria-expanded=true]')))
        )
          return;
        if (printShortcut) onPrint();
        else void save(event.shiftKey);
      } else if (event.key === 'Escape') {
        // Open lists, price popups and dialogs consume the first Escape.
        // With nothing open, Escape works like Cancel / Back (#75).
        const target = event.target;
        if (
          saving ||
          event.repeat ||
          (target instanceof Element &&
            target !== document.body &&
            (!target.closest('.invoice-workspace') ||
              target.closest(
                '[data-escape-layer], [role=combobox][aria-expanded=true]',
              )))
        )
          return;
        event.preventDefault();
        onBack();
      } else if (event.key === 'F2') {
        event.preventDefault();
        partyInput.current?.focus();
      } else if (event.key === 'F4' && !event.altKey) {
        event.preventDefault();
        goToField(document.getElementById('discount-value'));
      } else if (event.key === 'F8' || event.key === 'F9') {
        event.preventDefault();
        if (!event.repeat && (event.key === 'F8' || !editing))
          void save(event.key === 'F9');
      } else if (
        event.key === '?' &&
        !(event.target instanceof HTMLInputElement) &&
        !(event.target instanceof HTMLTextAreaElement)
      ) {
        event.preventDefault();
        setHelp(true);
      }
    }
    window.addEventListener('keydown', keyboard);
    return () => window.removeEventListener('keydown', keyboard);
  }, [
    save,
    onPrint,
    onBack,
    editing,
    saving,
    partyInput,
    partyDialog,
    itemDialog,
    help,
    setHelp,
  ]);
}
