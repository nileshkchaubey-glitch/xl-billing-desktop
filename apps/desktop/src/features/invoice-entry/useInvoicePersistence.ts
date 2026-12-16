import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from 'react';
import type {
  BillingApi,
  Invoice,
  InvoiceInput,
} from '../../../../../packages/contracts';
import { useUpdateActivity } from '../../services/update-activity';
import { errorMessage, invoiceSchema } from '../../lib/money';

interface Options {
  enabled?: boolean;
  api: BillingApi;
  restored: boolean;
  /** Status shown for a seeded form, for example a duplicated bill. */
  restoredLabel?: string;
  inputSnapshot: (includeEmpty?: boolean) => InvoiceInput;
  partyId: string;
  previewError: string | null;
  partyInput: RefObject<HTMLInputElement | null>;
  onDirty: (dirty: boolean) => void;
  onBusy: (busy: boolean) => void;
  onSaved: (invoice: Invoice, print: boolean, warning?: string) => void;
  /** Only after stock started: one short line for the saved-bill message. */
  stockWarning?: (invoiceId: string) => Promise<string | undefined>;
}

// One queue orders background drafts, explicit flush/discard, and invoice save.
// Successful invoice creation clears its draft atomically in the backend.
export function useInvoicePersistence({
  enabled = true,
  api,
  restored,
  restoredLabel = 'Draft restored',
  inputSnapshot,
  partyId,
  previewError,
  partyInput,
  onDirty,
  onBusy,
  onSaved,
  stockWarning,
}: Options) {
  const runActivity = useUpdateActivity();
  const [dirty, setDirty] = useState(restored);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draftStatus, setDraftStatus] = useState(
    restored ? restoredLabel : 'Not yet saved',
  );
  const saveLock = useRef(false);
  const draftTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const draftQueue = useRef<Promise<void>>(Promise.resolve());
  const discarded = useRef(false);
  const mounted = useRef(true);
  const markDirty = useCallback(() => {
    discarded.current = false;
    setDirty(true);
  }, []);
  useEffect(() => {
    if (enabled) onDirty(dirty);
  }, [enabled, dirty, onDirty]);
  useEffect(() => {
    if (enabled) onBusy(saving);
  }, [enabled, saving, onBusy]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      clearTimeout(draftTimer.current);
    };
  }, []);
  useEffect(() => {
    clearTimeout(draftTimer.current);
    if (!enabled || !dirty || saving || discarded.current) return;
    setDraftStatus('Saving draft…');
    draftTimer.current = setTimeout(() => {
      let snapshot: InvoiceInput;
      try {
        snapshot = inputSnapshot(true);
      } catch {
        setDraftStatus('Draft pending — check numeric fields');
        return;
      }
      const queued = draftQueue.current;
      draftQueue.current = runActivity('invoiceWork', () =>
        queued.catch(() => undefined).then(() => api.saveDraft(snapshot)),
      )
        .then(() => {
          if (mounted.current && !discarded.current)
            setDraftStatus('Draft saved on this device');
        })
        .catch((cause) => {
          if (mounted.current && !discarded.current)
            setDraftStatus(`Draft not saved: ${errorMessage(cause)}`);
        });
    }, 550);
    return () => clearTimeout(draftTimer.current);
  }, [enabled, api, inputSnapshot, dirty, saving, runActivity]);
  const discard = useCallback(async () => {
    if (!enabled) return;
    discarded.current = true;
    clearTimeout(draftTimer.current);
    try {
      await runActivity('invoiceWork', async () => {
        await draftQueue.current;
        await api.clearDraft();
      });
      setDirty(false);
    } catch (cause) {
      discarded.current = false;
      throw cause;
    }
  }, [enabled, api, runActivity]);
  const flushDraft = useCallback(async () => {
    if (!enabled) return;
    clearTimeout(draftTimer.current);
    const snapshot = inputSnapshot(true);
    await runActivity('invoiceWork', async () => {
      await draftQueue.current;
      await api.saveDraft(snapshot);
    });
  }, [enabled, api, inputSnapshot, runActivity]);
  useEffect(() => {
    const handler = (event: BeforeUnloadEvent) => {
      if (enabled && dirty && !discarded.current) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [enabled, dirty]);
  const save = useCallback(
    async (print: boolean) => {
      if (!enabled || saveLock.current) return;
      setError(null);
      let input: InvoiceInput;
      try {
        if (previewError) throw new Error(previewError);
        input = invoiceSchema.parse(inputSnapshot());
        if (!input.lines.length) throw new Error('Add at least one Item');
      } catch (cause) {
        setError(errorMessage(cause));
        if (!partyId) partyInput.current?.focus();
        return;
      }
      saveLock.current = true;
      setSaving(true);
      clearTimeout(draftTimer.current);
      try {
        const invoice = await runActivity('invoiceWork', async () => {
          await draftQueue.current;
          await api.previewInvoice(input);
          return api.createInvoice(input);
        });
        discarded.current = true;
        setDirty(false);
        onDirty(false);
        // Never throws: the bill is saved, a failed read only drops the line.
        const warning = stockWarning
          ? await stockWarning(invoice.id).catch(() => undefined)
          : undefined;
        if (warning) onSaved(invoice, print, warning);
        else onSaved(invoice, print);
      } catch (cause) {
        setError(errorMessage(cause));
      } finally {
        saveLock.current = false;
        setSaving(false);
      }
    },
    [
      enabled,
      api,
      runActivity,
      partyId,
      partyInput,
      inputSnapshot,
      previewError,
      onDirty,
      onSaved,
      stockWarning,
    ],
  );

  return {
    dirty,
    saving,
    error,
    draftStatus,
    markDirty,
    discard,
    flushDraft,
    save,
  };
}
