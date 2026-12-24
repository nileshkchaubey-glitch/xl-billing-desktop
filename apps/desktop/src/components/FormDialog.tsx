import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { errorMessage } from '../lib/money';
import { DiscardDialog } from './DiscardDialog';
import { Button } from './FormControls';
import { Modal } from './ui';

type Problems<F extends PropertyKey> = Partial<Record<F, string | null>>;

/**
 * What is typed in one add or edit dialog, the save lock and a failed save.
 * The screen works out its mistakes again on every change; `shown` gives the
 * ones to show: found by the last save, in a field not touched since.
 */
export function useFormDialog<V extends Record<string, string>>(
  start: () => V,
) {
  const [initial] = useState(start);
  const [values, setValues] = useState(initial);
  const [marked, setMarked] = useState<(keyof V)[]>([]);
  const [badSaves, setBadSaves] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  return {
    values,
    badSaves,
    error,
    busy,
    dirty: Object.keys(initial).some((name) => values[name] !== initial[name]),
    /** Value and change handler for the control of one field. */
    bind: (field: keyof V) => ({
      value: values[field],
      onChange: (event: { target: { value: string } }) => {
        const { value } = event.target;
        setValues((current) => ({ ...current, [field]: value }));
        setMarked((current) => current.filter((name) => name !== field));
      },
    }),
    shown: (found: Problems<keyof V>): Problems<keyof V> =>
      Object.fromEntries(
        marked.map((field) => [field, found[field]]),
      ) as Problems<keyof V>,
    /** Shows the mistakes found; without one it sends, once at a time. */
    async save<T>(
      found: Problems<keyof V>,
      send: () => Promise<T>,
      done: (saved: T) => void,
    ) {
      if (lock.current) return;
      setError(null);
      const bad = Object.keys(found).filter((field) => found[field]);
      setMarked(bad);
      if (bad.length) {
        setBadSaves((count) => count + 1);
        return;
      }
      lock.current = true;
      setBusy(true);
      try {
        const saved = await send();
        if (mounted.current) done(saved);
      } catch (cause) {
        if (mounted.current) setError(errorMessage(cause));
      } finally {
        lock.current = false;
        if (mounted.current) setBusy(false);
      }
    },
  };
}

/** The add or edit dialog that is open now. */
export interface OpenDialog {
  title: string;
  /** Something is typed that is not saved. */
  typed: boolean;
  saving: boolean;
}

/**
 * The app hears here what an open dialog holds, so it can ask the right
 * question before the window closes (#231, #235).
 */
export const OpenDialogContext = createContext<
  (dialog: OpenDialog | null) => void
>(() => undefined);

/** Enter saves from a select too; browsers do it only from a text input. */
function enterSaves(event: KeyboardEvent<HTMLFormElement>) {
  if (
    event.key !== 'Enter' ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey ||
    !(event.target instanceof HTMLSelectElement)
  )
    return;
  event.preventDefault();
  event.currentTarget.requestSubmit();
}

/**
 * One add or edit dialog: Enter saves, mistakes show under their fields, and
 * Esc, × and Cancel ask "Discard changes?" only when something was changed.
 */
export function FormDialog({
  title,
  description,
  form,
  problems,
  saveLabel,
  onSave,
  onClose,
  onCloseAutoFocus,
  className = '',
  children,
}: {
  title: string;
  description: string;
  form: Pick<
    ReturnType<typeof useFormDialog>,
    'badSaves' | 'error' | 'busy' | 'dirty'
  >;
  /** The mistakes on the screen now. */
  problems: Problems<string>;
  saveLabel: string;
  onSave: () => void;
  onClose: () => void;
  onCloseAutoFocus?: (event: Event) => void;
  className?: string;
  children: ReactNode;
}) {
  const { badSaves, error, busy, dirty } = form;
  const reportDialog = useContext(OpenDialogContext);
  useEffect(() => {
    reportDialog({ title, typed: dirty, saving: busy });
    return () => reportDialog(null);
  }, [title, dirty, busy, reportDialog]);
  const [discarding, setDiscarding] = useState(false);
  const element = useRef<HTMLFormElement>(null);
  // The field in use is locked while saving; it gets the focus back after.
  const lastField = useRef<Element | null>(null);
  useEffect(() => {
    if (badSaves)
      element.current
        ?.querySelector<HTMLElement>('[aria-invalid="true"]')
        ?.focus();
  }, [badSaves]);
  useEffect(() => {
    if (error && !busy && lastField.current instanceof HTMLElement)
      lastField.current.focus();
  }, [error, busy]);
  function close() {
    if (busy) return;
    // A quick second Esc can still land here, not in the question it opened.
    if (discarding) setDiscarding(false);
    else if (dirty) setDiscarding(true);
    else onClose();
  }
  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
      onCloseAutoFocus={onCloseAutoFocus}
      contentClassName={`form-dialog ${className}`.trim()}
      title={title}
      description={description}
    >
      <form
        ref={element}
        noValidate
        aria-busy={busy}
        onKeyDown={enterSaves}
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy) lastField.current = document.activeElement;
          onSave();
        }}
      >
        <fieldset disabled={busy}>{children}</fieldset>
        {error ? (
          <p className="form-dialog-problem" role="alert">
            Not saved. <span>{error}</span>
          </p>
        ) : (
          Object.values(problems).some(Boolean) && (
            <p className="form-dialog-problem" role="alert">
              Not saved. Check the fields in red.
            </p>
          )
        )}
        <div className="dialog-actions">
          <Button shortcut="Esc" disabled={busy} onClick={close}>
            Cancel
          </Button>
          <Button
            kind="main"
            type="submit"
            shortcut="Enter"
            busyText={busy ? 'Saving…' : undefined}
          >
            {saveLabel}
          </Button>
        </div>
      </form>
      <DiscardDialog
        open={discarding}
        onKeepEditing={() => setDiscarding(false)}
        onDiscard={onClose}
      />
    </Modal>
  );
}
