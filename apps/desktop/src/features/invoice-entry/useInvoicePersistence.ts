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
import { errorMessage, invoiceSchema } from '../../lib/money';

interface Options {
  enabled?: boolean;
  api: BillingApi;
  restored: boolean;
  inputSnapshot: (includeEmpty?: boolean) => InvoiceInput;
  partyId: string;
  previewError: string | null;
  partyInput: RefObject<HTMLInputElement | null>;
  onDirty: (dirty: boolean) => void;
  onBusy: (busy: boolean) => void;
  onSaved: (invoice: Invoice, print: boolean, warning?: string) => void;
}

// One queue orders background drafts, explicit flush/discard, and invoice save.
// Successful invoice creation clears its draft atomically in the backend.
export function useInvoicePersistence({
  enabled = true,
  api,
  restored,
  inputSnapshot,
  partyId,
  previewError,
  partyInput,
  onDirty,
  onBusy,
  onSaved,
}: Options) {
  const [dirty, setDirty] = useState(restored);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draftStatus, setDraftStatus] = useState(
    restored ? 'Draft restored' : 'Not yet saved',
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
      draftQueue.current = draftQueue.current
        .catch(() => undefined)
        .then(() => api.saveDraft(snapshot))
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
  }, [enabled, api, inputSnapshot, dirty, saving]);
  const discard = useCallback(async () => {
    if (!enabled) return;
    discarded.current = true;
    clearTimeout(draftTimer.current);
    await draftQueue.current;
    try {
      await api.clearDraft();
      setDirty(false);
    } catch (cause) {
      discarded.current = false;
      throw cause;
    }
  }, [enabled, api]);
  const flushDraft = useCallback(async () => {
    if (!enabled) return;
    clearTimeout(draftTimer.current);
    const snapshot = inputSnapshot(true);
    await draftQueue.current;
    await api.saveDraft(snapshot);
  }, [enabled, api, inputSnapshot]);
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
        await draftQueue.current;
        await api.previewInvoice(input);
        const invoice = await api.createInvoice(input);
        discarded.current = true;
        setDirty(false);
        onDirty(false);
        onSaved(invoice, print);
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
      partyId,
      partyInput,
      inputSnapshot,
      previewError,
      onDirty,
      onSaved,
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
