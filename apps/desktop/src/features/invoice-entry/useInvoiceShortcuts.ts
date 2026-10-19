import { useEffect, type RefObject } from 'react';

interface Options {
  save: (print: boolean) => Promise<void>;
  partyInput: RefObject<HTMLInputElement | null>;
  partyDialog: boolean;
  itemDialog: boolean;
  help: boolean;
  setHelp: (open: boolean) => void;
}

export function useInvoiceShortcuts({
  save,
  partyInput,
  partyDialog,
  itemDialog,
  help,
  setHelp,
}: Options) {
  useEffect(() => {
    function keyboard(event: KeyboardEvent) {
      if (
        partyDialog ||
        itemDialog ||
        help ||
        document.querySelector('[role=dialog]:not([aria-modal="false"])')
      )
        return;
      if (event.key === 'F2') {
        event.preventDefault();
        partyInput.current?.focus();
      } else if (event.key === 'F8' || event.key === 'F9') {
        event.preventDefault();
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
  }, [save, partyInput, partyDialog, itemDialog, help, setHelp]);
}
