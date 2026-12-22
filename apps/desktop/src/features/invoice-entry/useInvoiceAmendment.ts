import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  BillingApi,
  Invoice,
  InvoiceInput,
} from '../../../../../packages/contracts';
import { useUpdateActivity } from '../../services/update-activity';
import { errorMessage, invoiceSchema } from '../../lib/money';

// Edit persistence has no draft, numbering, preview command or issue operation.
// Rust rechecks revision, settlement, provenance and financial year atomically.
export function useInvoiceAmendment({
  api,
  invoice,
  reason,
  inputSnapshot,
  previewError,
  onRefused,
  onDirty,
  onBusy,
  onSaved,
}: {
  api: BillingApi;
  invoice?: Invoice;
  reason: string;
  inputSnapshot: () => InvoiceInput;
  previewError: string | null;
  /** A check stopped the save, so nothing was sent. */
  onRefused: () => void;
  onDirty: (dirty: boolean) => void;
  onBusy: (busy: boolean) => void;
  onSaved: (invoice: Invoice, print: boolean) => void;
}) {
  const runActivity = useUpdateActivity();
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lock = useRef(false);
  const completed = useRef(false);
  useEffect(() => {
    if (invoice) onDirty(dirty);
  }, [invoice, dirty, onDirty]);
  useEffect(() => {
    if (invoice) onBusy(saving);
  }, [invoice, saving, onBusy]);
  useEffect(() => {
    if (!invoice) return;
    const handler = (event: BeforeUnloadEvent) => {
      if (dirty && !completed.current) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [invoice, dirty]);
  const markDirty = useCallback(() => setDirty(true), []);
  const discard = useCallback(async () => {
    completed.current = true;
    setDirty(false);
  }, []);
  // Native close may discard edits after an explicit confirmation, never save a draft.
  const flushDraft = useCallback(async () => undefined, []);
  const save = useCallback(
    async (print: boolean) => {
      if (!invoice || lock.current || completed.current) return;
      setError(null);
      try {
        if (!reason.trim()) throw new Error('Enter a reason for this change');
        if (reason.trim().length > 1000)
          throw new Error('Reason allows at most 1000 characters');
        if (previewError) throw new Error(previewError);
        const snapshot = inputSnapshot();
        if (snapshot.lines.some((line) => !line.itemId))
          throw new Error('Choose an Item for every line');
        const input = invoiceSchema.parse(snapshot);
        if (!input.lines.length) throw new Error('Add at least one Item');
        if (
          input.partyId !== invoice.partyId ||
          input.receivedPaise !== '0' ||
          input.discount.kind !== 'AMOUNT'
        )
          throw new Error(
            'Party, discount type and receipts cannot change on Edit Invoice',
          );
        lock.current = true;
        setSaving(true);
        const saved = await runActivity('invoiceWork', () =>
          api.amendInvoice({
            invoiceId: invoice.id,
            expectedRevision: invoice.revision,
            input,
            reason,
          }),
        );
        completed.current = true;
        setDirty(false);
        onDirty(false);
        onSaved(saved, print);
      } catch (cause) {
        setError(errorMessage(cause));
        if (!lock.current) onRefused();
      } finally {
        lock.current = false;
        setSaving(false);
      }
    },
    [
      api,
      invoice,
      reason,
      inputSnapshot,
      previewError,
      onRefused,
      onDirty,
      onSaved,
      runActivity,
    ],
  );
  return {
    dirty,
    saving,
    error,
    draftStatus: dirty ? 'Unsaved changes' : 'Saved invoice',
    markDirty,
    discard,
    flushDraft,
    save,
  };
}
