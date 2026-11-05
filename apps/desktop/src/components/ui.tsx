import * as Dialog from '@radix-ui/react-dialog';
import { useRef, type ReactNode } from 'react';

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
export function Field({
  label,
  children,
  hint,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small className="muted">{hint}</small>}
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
