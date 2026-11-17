import { useRef, useState } from 'react';
import { ErrorBanner, Field, Modal } from './ui';
import { errorMessage } from '../lib/money';

// Mounted once per selected transaction. A failed identical request keeps its key.
export function MoveToBinDialog({
  description,
  onClose,
  onConfirm,
  onBusy,
}: {
  description: string;
  onClose: () => void;
  onConfirm: (reason: string, idempotencyKey: string) => Promise<void>;
  onBusy: (busy: boolean) => void;
}) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const request = useRef({ key: crypto.randomUUID(), reason: '' });
  const lock = useRef(false);
  const trimmed = reason.trim();
  const valid =
    trimmed.length > 0 &&
    Array.from(trimmed).length <= 1000 &&
    !trimmed.includes('\0');

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open && !lock.current) onClose();
      }}
      title="Delete transaction?"
      description={`Do you want to delete this transaction? ${description}`}
    >
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          if (lock.current || !valid) return;
          lock.current = true;
          setBusy(true);
          onBusy(true);
          setError(null);
          if (request.current.reason && request.current.reason !== trimmed) {
            request.current.key = crypto.randomUUID();
          }
          request.current.reason = trimmed;
          try {
            await onConfirm(trimmed, request.current.key);
          } catch (cause) {
            setError(errorMessage(cause));
          } finally {
            lock.current = false;
            setBusy(false);
            onBusy(false);
          }
        }}
      >
        <ErrorBanner message={error} />
        <Field label="Reason for deletion (1–1000 characters)">
          <textarea
            required
            maxLength={1000}
            disabled={busy}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
        </Field>
        <div className="dialog-actions">
          <button
            type="button"
            className="button"
            disabled={busy}
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="button danger-button"
            disabled={busy || !valid}
          >
            {busy ? 'Deleting…' : 'Delete'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
