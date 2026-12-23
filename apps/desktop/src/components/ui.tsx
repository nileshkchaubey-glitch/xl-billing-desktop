import * as Dialog from '@radix-ui/react-dialog';
import {
  createContext,
  useContext,
  useId,
  useRef,
  type ReactNode,
} from 'react';

export function Modal({
  open,
  onOpenChange,
  title,
  description,
  children,
  wide = false,
  onCloseAutoFocus,
  contentClassName,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
  wide?: boolean;
  onCloseAutoFocus?: (event: Event) => void;
  contentClassName?: string;
}) {
  const returnFocus = useRef<HTMLElement | null>(
    document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null,
  );
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content
          className={`dialog-content ${wide ? 'dialog-wide' : ''} ${contentClassName ?? ''}`.trim()}
          onEscapeKeyDown={(event) => {
            // Radix handles Escape during document capture, before a lookup's
            // own handler. Let the inner choices consume the first Escape.
            if (
              event.target instanceof Element &&
              event.target.closest('[data-escape-layer]')
            )
              event.preventDefault();
          }}
          onOpenAutoFocus={() => {
            const active = document.activeElement;
            // A child's native autoFocus can run before Radix's open callback.
            // Keep the captured opener instead of restoring to the closing dialog.
            if (
              active instanceof HTMLElement &&
              !active.closest('[role="dialog"]')
            )
              returnFocus.current = active;
          }}
          onCloseAutoFocus={(event) => {
            if (onCloseAutoFocus) onCloseAutoFocus(event);
            else if (returnFocus.current?.isConnected) {
              event.preventDefault();
              returnFocus.current.focus();
            }
          }}
        >
          <div className="dialog-heading">
            <Dialog.Title>{title}</Dialog.Title>
            <Dialog.Close className="icon-button" aria-label="Close dialog">
              ×
            </Dialog.Close>
          </div>
          <Dialog.Description
            className={description ? 'muted dialog-description' : 'sr-only'}
          >
            {description ?? title}
          </Dialog.Description>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

type FieldControl = {
  'aria-labelledby': string;
  'aria-describedby'?: string;
  'aria-required'?: true;
  'aria-invalid'?: true;
};
const FieldContext = createContext<FieldControl | null>(null);

/**
 * Name, hint, error and required state for the control inside a Field. The
 * shared Input and Select read it; a plain input keeps its name from the label.
 */
export function useFieldControl() {
  return useContext(FieldContext);
}

/**
 * Label, control, hint, warning and error. `error` shows under the control in
 * place of `warning`, which only asks to check the value and stops nothing.
 */
export function Field({
  label,
  children,
  hint,
  warning,
  error,
  required = false,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
  warning?: string;
  error?: string | null;
  required?: boolean;
}) {
  const id = useId();
  const describedBy = [
    hint && `${id}-hint`,
    warning && !error && `${id}-warning`,
    error && `${id}-error`,
  ]
    .filter(Boolean)
    .join(' ');
  const control: FieldControl = {
    'aria-labelledby': `${id}-label`,
    'aria-describedby': describedBy || undefined,
    'aria-required': required || undefined,
    'aria-invalid': error ? true : undefined,
  };
  return (
    <label className="field">
      {required ? (
        <span>
          <span id={`${id}-label`}>{label}</span>
          <span className="field-star" aria-hidden="true">
            {' *'}
          </span>
        </span>
      ) : (
        <span id={`${id}-label`}>{label}</span>
      )}
      <FieldContext.Provider value={control}>{children}</FieldContext.Provider>
      {hint && (
        <small id={`${id}-hint`} className="muted">
          {hint}
        </small>
      )}
      {warning && !error && (
        <small id={`${id}-warning`} className="field-warning">
          {warning}
        </small>
      )}
      {error && (
        <small id={`${id}-error`} className="field-problem">
          {error}
        </small>
      )}
    </label>
  );
}
export function ErrorBanner({ message }: { message: string | null }) {
  return message ? (
    <div className="error-banner" role="alert">
      {message}
    </div>
  ) : null;
}
