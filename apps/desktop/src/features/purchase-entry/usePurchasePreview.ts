import { useEffect, useMemo, useState } from 'react';
import type {
  BillingApi,
  PurchaseLine,
  PurchaseTotals,
} from '../../../../../packages/contracts';
import { errorMessage } from '../../lib/money';
import { buildPurchase, type PurchaseForm } from './purchaseModel';

export interface PurchasePreviewState {
  /** Totals from Rust preview_purchase; null until a bill can be previewed. */
  totals: PurchaseTotals | null;
  /** Rust preview line per editor row (blank rows have none). */
  lineByRow: Map<number, PurchaseLine>;
  /** Short reason the totals cannot be shown (React check or Rust error). */
  error: string | null;
  /** A newer preview is on its way; the shown totals are the previous ones. */
  pending: boolean;
}

/**
 * Asks Rust for the purchase totals a short moment after typing stops.
 * Nothing is saved and no number is taken.
 */
export function usePurchasePreview(
  api: BillingApi,
  form: PurchaseForm,
): PurchasePreviewState {
  const built = useMemo(() => {
    try {
      return { value: buildPurchase(form), error: null };
    } catch (cause) {
      return { value: null, error: errorMessage(cause) };
    }
  }, [form]);
  const [state, setState] = useState<{
    totals: PurchaseTotals | null;
    rows: number[];
    error: string | null;
    pending: boolean;
  }>({ totals: null, rows: [], error: null, pending: false });
  useEffect(() => {
    if (!built.value) {
      setState({ totals: null, rows: [], error: built.error, pending: false });
      return;
    }
    const { input, rows } = built.value;
    let current = true;
    setState((previous) => ({ ...previous, pending: true }));
    const timer = setTimeout(() => {
      void Promise.resolve()
        .then(() => api.previewPurchase(input))
        .then((totals) => {
          if (current) setState({ totals, rows, error: null, pending: false });
        })
        .catch((cause) => {
          if (current)
            setState({
              totals: null,
              rows: [],
              error: errorMessage(cause),
              pending: false,
            });
        });
    }, 200);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [api, built]);
  const lineByRow = useMemo(() => {
    const map = new Map<number, PurchaseLine>();
    state.rows.forEach((row, index) => {
      const line = state.totals?.lines[index];
      if (line) map.set(row, line);
    });
    return map;
  }, [state.rows, state.totals]);
  return {
    totals: state.totals,
    lineByRow,
    error: state.error,
    pending: state.pending,
  };
}
