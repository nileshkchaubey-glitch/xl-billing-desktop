import type { BillingApi, Payment } from '../../../../../packages/contracts';

export type CollectionMethod = Payment['method'];
export const collectionMethods: CollectionMethod[] = [
  'Cash',
  'UPI',
  'Bank',
  'Other',
];

export interface CollectionDay {
  date: string;
  Cash: bigint;
  UPI: bigint;
  Bank: bigint;
  Other: bigint;
  total: bigint;
  reversed: bigint;
  activeCount: number;
  reversedCount: number;
}

export interface CollectionSummary {
  days: CollectionDay[];
  totals: CollectionDay;
  receiptCount: number;
}

function emptyDay(date: string): CollectionDay {
  return {
    date,
    Cash: 0n,
    UPI: 0n,
    Bank: 0n,
    Other: 0n,
    total: 0n,
    reversed: 0n,
    activeCount: 0,
    reversedCount: 0,
  };
}

const changed =
  'Receipt data changed during collection summary. Refresh and try again.';

// All calculations are display-only, based on persisted Rust-issued receipt amounts.
// REVERSED receipts are excluded from active collection, not treated as cash refunds.
export async function dailyCollection(
  api: BillingApi,
  filter: { fromDate: string; toDate: string; partyId: string | null },
): Promise<CollectionSummary> {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(filter.fromDate) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(filter.toDate) ||
    filter.fromDate > filter.toDate
  ) {
    throw new Error('Choose a valid From and To date.');
  }

  const request = { ...filter, limit: 200 };
  const days = new Map<string, CollectionDay>();
  const seen = new Set<string>();
  let offset = 0;
  let totalRows: number | undefined;
  let activeTotal: string | undefined;
  let firstPage: Payment[] = [];
  let activeSum = 0n;

  while (true) {
    const page = await api.listPayments({ ...request, offset });
    if (totalRows === undefined) {
      totalRows = page.totalRows;
      activeTotal = page.activeTotalPaise;
      firstPage = page.rows;
    }
    if (
      !Number.isSafeInteger(page.totalRows) ||
      page.totalRows < 0 ||
      page.totalRows !== totalRows ||
      page.activeTotalPaise !== activeTotal ||
      page.rows.length > request.limit ||
      offset + page.rows.length > totalRows ||
      (offset < totalRows && !page.rows.length)
    ) {
      throw new Error(changed);
    }
    for (const receipt of page.rows) {
      if (
        seen.has(receipt.id) ||
        receipt.paymentDate < filter.fromDate ||
        receipt.paymentDate > filter.toDate ||
        (filter.partyId && receipt.partyId !== filter.partyId) ||
        !collectionMethods.includes(receipt.method) ||
        !['ACTIVE', 'REVERSED'].includes(receipt.status)
      ) {
        throw new Error(changed);
      }
      seen.add(receipt.id);
      const amount = BigInt(receipt.amountPaise);
      if (amount <= 0n) throw new Error(changed);
      const day =
        days.get(receipt.paymentDate) ?? emptyDay(receipt.paymentDate);
      if (receipt.status === 'ACTIVE') {
        day[receipt.method] += amount;
        day.total += amount;
        day.activeCount += 1;
        activeSum += amount;
      } else {
        day.reversed += amount;
        day.reversedCount += 1;
      }
      days.set(day.date, day);
    }
    offset += page.rows.length;
    if (offset >= totalRows) break;
  }

  if (seen.size !== totalRows || activeSum.toString() !== activeTotal) {
    throw new Error(changed);
  }
  // Cross-page data is not a native snapshot: reject detectable changes.
  const latest = await api.listPayments({ ...request, offset: 0 });
  if (
    latest.totalRows !== totalRows ||
    latest.activeTotalPaise !== activeTotal ||
    JSON.stringify(latest.rows) !== JSON.stringify(firstPage)
  ) {
    throw new Error(changed);
  }

  const totals = emptyDay('TOTAL');
  const sorted = [...days.values()].sort((a, b) =>
    b.date.localeCompare(a.date),
  );
  for (const day of sorted) {
    for (const method of collectionMethods) totals[method] += day[method];
    totals.total += day.total;
    totals.reversed += day.reversed;
    totals.activeCount += day.activeCount;
    totals.reversedCount += day.reversedCount;
  }
  return { days: sorted, totals, receiptCount: seen.size };
}
