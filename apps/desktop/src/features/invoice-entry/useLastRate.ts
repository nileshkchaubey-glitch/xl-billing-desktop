import { useRef, useState, type Dispatch, type SetStateAction } from 'react';
import type {
  BillingApi,
  Item,
  ItemRateHistory,
} from '../../../../../packages/contracts';
import { rupees, type EditorLine } from '../../lib/money';

interface Options {
  automaticRate?: boolean;
  api: BillingApi;
  items: Item[];
  partyId: string;
  updateLine: (index: number, change: Partial<EditorLine>) => void;
  setLines: Dispatch<SetStateAction<EditorLine[]>>;
}

export function useLastRate({
  automaticRate = true,
  api,
  items,
  partyId,
  updateLine,
  setLines,
}: Options) {
  const [lastRateStatus, setLastRateStatus] = useState<Record<number, string>>(
    {},
  );
  const lastRateRequests = useRef<Record<number, number>>({});
  const lastRateSequence = useRef(0);
  const historyRequests = useRef<Record<number, number>>({});
  const [rateHistory, setRateHistory] = useState<
    Record<
      number,
      {
        itemId: string;
        rates: ItemRateHistory[];
        error?: string;
        loading?: boolean;
      }
    >
  >({});

  async function loadRateHistory(index: number, itemId: string) {
    const request = ++lastRateSequence.current;
    historyRequests.current[index] = request;
    if (!partyId || !itemId) return;
    if (!automaticRate)
      setRateHistory((current) => ({
        ...current,
        [index]: { itemId, rates: [], loading: true },
      }));
    try {
      const rates = await api.itemRateHistory(partyId, itemId);
      if (historyRequests.current[index] === request)
        setRateHistory((current) => ({
          ...current,
          [index]: { itemId, rates },
        }));
    } catch {
      if (historyRequests.current[index] === request)
        setRateHistory((current) => ({
          ...current,
          [index]: {
            itemId,
            rates: [],
            error: 'Rate history unavailable. Focus Rate again to retry.',
          },
        }));
    }
  }
  async function chooseItem(index: number, itemId: string) {
    const item = items.find((candidate) => candidate.id === itemId);
    if (!automaticRate) {
      historyRequests.current[index] = ++lastRateSequence.current;
      lastRateRequests.current[index] = ++lastRateSequence.current;
      updateLine(index, { itemId });
      return;
    }
    void loadRateHistory(index, itemId);
    updateLine(index, {
      itemId,
      ...(item ? { rate: rupees(item.saleRatePaise) } : {}),
    });
    // Row indexes can be reused after removal. Never reuse a request token:
    // a delayed response must belong to this particular selection.
    const request = ++lastRateSequence.current;
    lastRateRequests.current[index] = request;
    if (!item || !partyId) {
      setLastRateStatus((current) => ({ ...current, [index]: '' }));
      return;
    }
    setLastRateStatus((current) => ({
      ...current,
      [index]: 'Looking up last rate…',
    }));
    try {
      const rate = await api.lastRate(partyId, itemId);
      if (lastRateRequests.current[index] !== request) return;
      setLines((current) =>
        current.map((line, row) =>
          row === index &&
          line.itemId === itemId &&
          line.rate === rupees(item.saleRatePaise)
            ? { ...line, rate: rupees(rate ?? item.saleRatePaise) }
            : line,
        ),
      );
      setLastRateStatus((current) => ({
        ...current,
        [index]: rate === null ? 'Master rate' : 'Last Party rate',
      }));
    } catch {
      if (lastRateRequests.current[index] === request)
        setLastRateStatus((current) => ({
          ...current,
          [index]: 'Master rate · last rate unavailable',
        }));
    }
  }

  function changeRate(index: number, value: string) {
    lastRateRequests.current[index] = ++lastRateSequence.current;
    updateLine(index, { rate: value });
    setLastRateStatus((current) => ({ ...current, [index]: 'Custom rate' }));
  }

  function clearLastRates() {
    // Clearing request ownership also invalidates selections from the prior Party
    // or row layout. The sequence survives so reused indexes never reuse tokens.
    lastRateRequests.current = {};
    historyRequests.current = {};
    setRateHistory({});
    setLastRateStatus({});
  }

  return {
    lastRateStatus,
    rateHistory,
    loadRateHistory,
    chooseItem,
    changeRate,
    clearLastRates,
  };
}
