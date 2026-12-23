import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Button } from '../../components/FormControls';
import { LastSaved, useToast } from '../../components/SaveMessages';
import { errorMessage } from '../../lib/money';

function timeNow() {
  return new Date().toLocaleString('en-IN', {
    dateStyle: 'short',
    timeStyle: 'short',
  });
}

/**
 * One settings form (#139): save lock, saved toast, "Last saved" line, and a
 * failed save keeps what was typed. F8 / Ctrl+S on the Settings page saves the
 * open forms that have `data-changed`.
 */
export function SettingsForm({
  changed,
  saveLabel,
  savedText,
  check,
  problem = false,
  shortcut = false,
  disabled = false,
  actions,
  onSave,
  onChanged,
  onBusy,
  children,
}: {
  /** Something here is not saved yet. */
  changed: boolean;
  saveLabel: string;
  /** For the toast, for example "Business details saved". */
  savedText: string;
  /** Marks the mistakes under their fields; false stops the save. */
  check?: () => boolean;
  /** A marked mistake is still on the screen. */
  problem?: boolean;
  /** Shows F8 on the button; only the Settings page has the key. */
  shortcut?: boolean;
  disabled?: boolean;
  /** Other buttons, before Save. */
  actions?: ReactNode;
  onSave: () => Promise<void>;
  onChanged?: (changed: boolean) => void;
  onBusy?: (busy: boolean) => void;
  children: ReactNode;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastSaved, setLastSaved] = useState<string | null>(null);
  const [badSaves, setBadSaves] = useState(0);
  const lock = useRef(false);
  const element = useRef<HTMLFormElement>(null);
  const lastField = useRef<Element | null>(null);

  const report = useEffectEvent((value: boolean) => onChanged?.(value));
  useEffect(() => {
    report(changed);
    if (changed) setLastSaved(null);
  }, [changed]);
  useEffect(() => {
    if (badSaves)
      element.current
        ?.querySelector<HTMLElement>('[aria-invalid="true"]')
        ?.focus();
  }, [badSaves]);
  // The save locks the fields; the one in use gets the focus back after it.
  useEffect(() => {
    if (
      !busy &&
      document.activeElement === document.body &&
      lastField.current instanceof HTMLElement
    )
      lastField.current.focus();
  }, [busy]);

  async function save() {
    if (lock.current || disabled) return;
    setError(null);
    if (check && !check()) {
      setBadSaves((count) => count + 1);
      return;
    }
    lock.current = true;
    lastField.current = document.activeElement;
    setBusy(true);
    onBusy?.(true);
    try {
      await onSave();
      setLastSaved(timeNow());
      toast.saved(savedText);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      lock.current = false;
      setBusy(false);
      onBusy?.(false);
    }
  }

  return (
    <form
      ref={element}
      noValidate
      className="settings-form"
      aria-busy={busy}
      data-changed={changed || undefined}
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <fieldset disabled={busy || disabled}>{children}</fieldset>
      {(error || problem) && (
        <p className="settings-problem" role="alert">
          Not saved. <span>{error ?? 'Check the fields in red.'}</span>
        </p>
      )}
      <fieldset className="settings-save" disabled={busy}>
        <LastSaved record={lastSaved} />
        {actions}
        <Button
          kind="main"
          type="submit"
          shortcut={shortcut ? 'F8' : undefined}
          aria-keyshortcuts={shortcut ? 'F8 Control+S' : undefined}
          busyText={busy ? 'Saving…' : undefined}
          disabled={disabled}
        >
          {saveLabel}
        </Button>
      </fieldset>
    </form>
  );
}
