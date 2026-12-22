import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  BillingApi,
  PurchaseBill,
  PurchaseInput,
} from '../../../../../packages/contracts';
import { errorMessage } from '../../lib/money';
import {
  buildPurchase,
  purchaseSignature,
  type PurchaseForm,
} from './purchaseModel';

interface Options {
  api: BillingApi;
  /** The saved bill being edited; undefined on New Purchase. */
  bill?: PurchaseBill;
  form: PurchaseForm;
  reason: string;
  /** The edit was not saved; a check here or Rust says why. */
  onRefused: (message: string) => void;
  onDirty: (dirty: boolean) => void;
  onBusy: (busy: boolean) => void;
  onSaved: (bill: PurchaseBill, andNew: boolean) => void;
}

/**
 * Edit Purchase save (#99), the mirror of Edit Invoice: no draft and no
 * number. Rust amend_purchase checks the reason, the expected revision, the
 * supplier, the FY and any Payment-Out, and re-posts stock; its message is
 * shown as it is.
 *
 * Request key: a retry of the same edit reuses its key, so an edit that went
 * through is never saved twice. A changed bill or reason gets a new key.
 */
export function usePurchaseAmendment({
  api,
  bill,
  form,
  reason,
  onRefused,
  onDirty,
  onBusy,
  onSaved,
}: Options) {
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const key = useRef(crypto.randomUUID());
  const attempted = useRef<string | null>(null);
  const lock = useRef(false);
  const completed = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (bill) onDirty(dirty);
  }, [bill, dirty, onDirty]);
  useEffect(() => {
    if (bill) onBusy(saving);
  }, [bill, saving, onBusy]);
  useEffect(() => {
    if (!bill) return;
    const handler = (event: BeforeUnloadEvent) => {
      if (dirty && !completed.current) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [bill, dirty]);
  const markDirty = useCallback(() => setDirty(true), []);
  // Leaving an edit keeps the saved bill; there is no draft to remove.
  const discard = useCallback(async () => {
    completed.current = true;
    setDirty(false);
  }, []);
  const flushDraft = useCallback(async () => undefined, []);
  const save = useCallback(
    async (andNew: boolean) => {
      if (!bill || lock.current || completed.current) return;
      setError(null);
      let input: PurchaseInput;
      try {
        if (!reason.trim()) throw new Error('Enter a reason for this change');
        if (Array.from(reason.trim()).length > 1000)
          throw new Error('Reason allows at most 1000 characters');
        input = buildPurchase(form).input;
      } catch (cause) {
        setError(errorMessage(cause));
        onRefused(errorMessage(cause));
        return;
      }
      const signature = `${purchaseSignature(input)}\n${reason.trim()}`;
      if (attempted.current !== null && attempted.current !== signature)
        key.current = crypto.randomUUID();
      attempted.current = signature;
      lock.current = true;
      setSaving(true);
      try {
        const saved = await api.amendPurchase({
          purchaseId: bill.id,
          expectedRevision: bill.revision,
          input: { ...input, idempotencyKey: key.current },
          reason: reason.trim(),
        });
        completed.current = true;
        setDirty(false);
        onDirty(false);
        onSaved(saved, andNew);
      } catch (cause) {
        if (mounted.current) {
          setError(errorMessage(cause));
          onRefused(errorMessage(cause));
        }
      } finally {
        lock.current = false;
        if (mounted.current) setSaving(false);
      }
    },
    [api, bill, form, reason, onRefused, onDirty, onSaved],
  );
  return {
    dirty,
    saving,
    error,
    draftStatus: dirty ? 'Unsaved changes' : 'Saved purchase',
    markDirty,
    discard,
    flushDraft,
    save,
  };
}
