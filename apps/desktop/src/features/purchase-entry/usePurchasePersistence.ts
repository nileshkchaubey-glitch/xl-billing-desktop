import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  BillingApi,
  PurchaseBill,
  PurchaseInput,
} from '../../../../../packages/contracts';
import { errorMessage } from '../../lib/money';
import {
  buildPurchase,
  draftInput,
  purchaseSignature,
  type PurchaseForm,
} from './purchaseModel';

interface Options {
  api: BillingApi;
  form: PurchaseForm;
  restored: boolean;
  /** The purchase was not saved; a check here or Rust says why. */
  onRefused: (message: string) => void;
  onDirty: (dirty: boolean) => void;
  onBusy: (busy: boolean) => void;
  onSaved: (bill: PurchaseBill, andNew: boolean) => void;
  /** False while the editor edits a saved bill (#99): no draft, no guards. */
  enabled?: boolean;
}

/**
 * Purchase draft and save (#98), the same way as New Sale: one queue orders
 * the background draft, flush/discard and save. Rust clears the purchase
 * draft in the same transaction as a successful save.
 *
 * Request key: a retry of the same bill reuses its key, so a save that went
 * through is never made twice. After the bill changes, the next save gets a
 * new key; the old key was refused by Rust, which records a key only when
 * the purchase is saved.
 */
export function usePurchasePersistence({
  api,
  form,
  restored,
  onRefused,
  onDirty,
  onBusy,
  onSaved,
  enabled = true,
}: Options) {
  const [dirty, setDirty] = useState(restored);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draftStatus, setDraftStatus] = useState(
    restored ? 'Draft restored' : 'Not yet saved',
  );
  const key = useRef(form.key);
  const attempted = useRef<string | null>(null);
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
  const draftSnapshot = useCallback(
    (): PurchaseInput => ({
      ...draftInput(form),
      idempotencyKey: key.current,
    }),
    [form],
  );
  useEffect(() => {
    clearTimeout(draftTimer.current);
    if (!enabled || !dirty || saving || discarded.current) return;
    setDraftStatus('Saving draft…');
    draftTimer.current = setTimeout(() => {
      const snapshot = draftSnapshot();
      const queued = draftQueue.current;
      draftQueue.current = queued
        .catch(() => undefined)
        .then(() => api.savePurchaseDraft(snapshot))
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
  }, [api, draftSnapshot, enabled, dirty, saving]);
  const discard = useCallback(async () => {
    discarded.current = true;
    clearTimeout(draftTimer.current);
    try {
      await draftQueue.current.catch(() => undefined);
      await api.clearPurchaseDraft();
      setDirty(false);
    } catch (cause) {
      discarded.current = false;
      throw cause;
    }
  }, [api]);
  const flushDraft = useCallback(async () => {
    clearTimeout(draftTimer.current);
    const snapshot = draftSnapshot();
    await draftQueue.current.catch(() => undefined);
    await api.savePurchaseDraft(snapshot);
  }, [api, draftSnapshot]);
  useEffect(() => {
    if (!enabled) return;
    const handler = (event: BeforeUnloadEvent) => {
      if (dirty && !discarded.current) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [enabled, dirty]);
  const save = useCallback(
    async (andNew: boolean) => {
      if (saveLock.current) return;
      setError(null);
      let input: PurchaseInput;
      try {
        input = buildPurchase(form).input;
      } catch (cause) {
        setError(errorMessage(cause));
        onRefused(errorMessage(cause));
        return;
      }
      const signature = purchaseSignature(input);
      if (attempted.current !== null && attempted.current !== signature)
        key.current = crypto.randomUUID();
      attempted.current = signature;
      input = { ...input, idempotencyKey: key.current };
      saveLock.current = true;
      setSaving(true);
      clearTimeout(draftTimer.current);
      try {
        await draftQueue.current.catch(() => undefined);
        const bill = await api.createPurchase(input);
        discarded.current = true;
        setDirty(false);
        onDirty(false);
        onSaved(bill, andNew);
      } catch (cause) {
        // Rust errors are shown as they are (for example a duplicate
        // supplier bill no.); the bill stays on screen.
        if (mounted.current) {
          setError(errorMessage(cause));
          onRefused(errorMessage(cause));
        }
      } finally {
        saveLock.current = false;
        if (mounted.current) setSaving(false);
      }
    },
    [api, form, onRefused, onDirty, onSaved],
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
