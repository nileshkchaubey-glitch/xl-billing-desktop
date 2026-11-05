import { useEffect, useRef, useState } from 'react';
import type {
  BillingApi,
  ItemRateHistory,
} from '../../../../../packages/contracts';
import { RateHistory } from '../invoice-entry/RateHistory';
import { rupees } from '../../lib/money';

/** Mounted per stable line + Item selection. History never selects a rate. */
export function AmendmentRate({
  api,
  partyId,
  itemId,
  row,
  value,
  disabled,
  onChange,
  onNextItem,
}: {
  api: BillingApi;
  partyId: string;
  itemId: string;
  row: number;
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
  onNextItem: () => void;
}) {
  const [history, setHistory] = useState<{
    rates?: ItemRateHistory[];
    error?: string;
    loading: boolean;
  }>({ loading: false });
  const mounted = useRef(false);
  const pending = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  async function load() {
    if (pending.current || !itemId || history.rates) return;
    pending.current = true;
    setHistory({ loading: true });
    try {
      const rates = await api.itemRateHistory(partyId, itemId);
      if (mounted.current) setHistory({ rates, loading: false });
    } catch {
      if (mounted.current)
        setHistory({
          loading: false,
          error: 'Rate history unavailable. Retry to load saved prices.',
        });
    } finally {
      pending.current = false;
    }
  }

  return (
    <RateHistory
      row={row}
      label={`Edit Rate ${row + 1}`}
      required
      rates={history.rates}
      error={history.error}
      loading={history.loading}
      disabled={disabled}
      historyEnabled={!!itemId}
      value={value}
      onChange={onChange}
      onNextItem={onNextItem}
      onLoad={() => void load()}
      onRetry={() => void load()}
      onUse={(rate) => onChange(rupees(rate))}
    />
  );
}
