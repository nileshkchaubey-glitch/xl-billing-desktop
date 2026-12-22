import type {
  BillingApi,
  PurchaseFilter,
  PurchaseSummary,
} from '../../../../../packages/contracts';
import { displayDate, rupees, todayInIndia } from '../../lib/money';

/** Register status of a purchase bill; a text label always goes with the colour. */
export type PurchaseState = 'Active' | 'Cancelled' | 'In bin';

export function purchaseState(
  record: Pick<PurchaseSummary, 'status' | 'inBin'>,
): PurchaseState {
  if (record.status === 'ACTIVE') return 'Active';
  return record.inBin ? 'In bin' : 'Cancelled';
}

export function purchaseStateTone(state: PurchaseState) {
  return state === 'Active'
    ? ('paid' as const)
    : state === 'In bin'
      ? ('part' as const)
      : ('off' as const);
}

/** "1 item", "3 items". */
export function itemCountLabel(count: number) {
  return `${count} ${count === 1 ? 'item' : 'items'}`;
}

const PAGE = 500;

/**
 * Every purchase bill, newest first, read page by page from Rust
 * list_purchases (at most 500 rows a call). The register filters, sorts and
 * totals on screen like the Sales register.
 */
export async function loadAllPurchases(
  api: Pick<BillingApi, 'listPurchases'>,
  filter: Omit<PurchaseFilter, 'offset' | 'limit'> = {},
): Promise<PurchaseSummary[]> {
  const rows: PurchaseSummary[] = [];
  for (;;) {
    const page = await api.listPurchases({
      ...filter,
      offset: rows.length,
      limit: PAGE,
    });
    rows.push(...page.rows);
    if (!page.rows.length || rows.length >= page.totalRows) return rows;
  }
}

/** Search box: our no., supplier bill no. or supplier name. */
export function matchesPurchaseSearch(record: PurchaseSummary, text: string) {
  const query = text.trim().toLocaleLowerCase();
  if (!query) return true;
  return [
    record.purchaseNumber,
    record.supplierBillNo ?? '',
    record.supplierName,
  ]
    .join(' ')
    .toLocaleLowerCase()
    .includes(query);
}

/** Total of active bills only; cancelled and binned bills are not owed. */
export function activeTotals(records: readonly PurchaseSummary[]) {
  return records.reduce(
    (sum, record) =>
      record.status === 'ACTIVE'
        ? {
            count: sum.count + 1,
            totalPaise: sum.totalPaise + BigInt(record.totalPaise),
          }
        : sum,
    { count: 0, totalPaise: 0n },
  );
}

/** CSV / print rows: header, one row per bill, then the active total. */
export function purchaseExportRows(
  records: readonly PurchaseSummary[],
): string[][] {
  const totals = activeTotals(records);
  return [
    [
      'Sr. No.',
      'Date',
      'Our no.',
      'Supplier bill no.',
      'Supplier',
      'Items',
      'Total',
      'Status',
    ],
    ...records.map((record, index) => [
      String(index + 1),
      displayDate(record.billDate),
      record.purchaseNumber,
      record.supplierBillNo ?? '',
      record.supplierName,
      String(record.lineCount),
      rupees(record.totalPaise),
      purchaseState(record),
    ]),
    [
      `Total (${totals.count} active)`,
      '',
      '',
      '',
      '',
      '',
      rupees(totals.totalPaise),
      '',
    ],
  ];
}

/** India date (YYYY-MM-DD) of a saved UTC time, like the Recycle Bin's deleted-on date. */
export function indiaDateOf(timestamp: string): string {
  const time = new Date(timestamp);
  return Number.isNaN(time.getTime())
    ? timestamp.slice(0, 10)
    : todayInIndia(time);
}

/** Saved time in India, for example "11/12/2026, 01:30 am". */
export function savedAt(timestamp: string): string {
  const time = new Date(timestamp);
  if (Number.isNaN(time.getTime())) return timestamp;
  const clock = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
  }).format(time);
  return `${displayDate(indiaDateOf(timestamp))}, ${clock}`;
}

/** One purchase bill in the Recycle Bin (read-only; restore is not built). */
export interface PurchaseBinRow {
  id: string;
  purchaseId: string;
  purchaseNumber: string;
  billDate: string;
  supplierName: string;
  totalPaise: string;
  reason: string;
  /** India date, YYYY-MM-DD. */
  deletedOn: string;
}

/**
 * Purchase bills in the Recycle Bin (#99). They live in their own bin table
 * (#97 decision 6), so they are read through list_purchases (cancelled, in
 * bin) and get_purchase for the deleted-on date and reason.
 */
export async function loadPurchaseBinRows(
  api: Pick<BillingApi, 'listPurchases' | 'getPurchase'>,
): Promise<PurchaseBinRow[]> {
  const binned = (await loadAllPurchases(api, { status: 'CANCELLED' })).filter(
    (row) => row.inBin,
  );
  const details = await Promise.all(
    binned.map((row) => api.getPurchase(row.id)),
  );
  return details.flatMap(({ binEntry }) =>
    binEntry
      ? [
          {
            id: binEntry.id,
            purchaseId: binEntry.purchaseId,
            purchaseNumber: binEntry.purchaseNumber,
            billDate: binEntry.billDate,
            supplierName: binEntry.supplierName,
            totalPaise: binEntry.totalPaise,
            reason: binEntry.reason,
            deletedOn: indiaDateOf(binEntry.deletedAt),
          },
        ]
      : [],
  );
}

/** What happened in one saved version of a bill, in plain words. */
export function revisionAction(action: string) {
  return action === 'SAVED' || action === 'ISSUED'
    ? 'Saved'
    : action === 'AMENDED'
      ? 'Edited'
      : action === 'CANCELLED'
        ? 'Cancelled'
        : action;
}
