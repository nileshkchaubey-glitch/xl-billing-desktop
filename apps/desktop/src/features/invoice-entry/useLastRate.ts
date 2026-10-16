import { useRef, useState, type Dispatch, type SetStateAction } from 'react';
import type { BillingApi, Item } from '../../../../../packages/contracts';
import { rupees, type EditorLine } from '../../lib/money';

interface Options {
  api: BillingApi;
  items: Item[];
  partyId: string;
  updateLine: (index: number, change: Partial<EditorLine>) => void;
  setLines: Dispatch<SetStateAction<EditorLine[]>>;
}

export function useLastRate({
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
  async function chooseItem(index: number, itemId: string) {
    const item = items.find((candidate) => candidate.id === itemId);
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
    lastRateRequests.current[index] =
      (lastRateRequests.current[index] ?? 0) + 1;
    updateLine(index, { rate: value });
    setLastRateStatus((current) => ({ ...current, [index]: 'Custom rate' }));
  }

  function clearLastRates() {
    // Clearing request ownership also invalidates selections from the prior Party
    // or row layout. The sequence survives so reused indexes never reuse tokens.
    lastRateRequests.current = {};
    setLastRateStatus({});
  }

  return { lastRateStatus, chooseItem, changeRate, clearLastRates };
}
