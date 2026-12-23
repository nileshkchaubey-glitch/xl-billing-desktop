import type {
  BillingApi,
  Payment,
  PaymentPage,
} from '../../../../../packages/contracts';
import { displayDate, rupees } from '../../lib/money';

export type PaymentSortField =
  'DATE' | 'PARTY' | 'AMOUNT' | 'METHOD' | 'STATUS';

/** Every receipt matching the Rust filter, in Rust order, with Rust's active total. */
export interface PaymentRegisterData {
  rows: Payment[];
  totalRows: number;
  activeTotalPaise: string;
}

const changed = 'Receipt history changed while loading. Open it again.';

/**
 * Loads every matching receipt page by page. Rust filters by Party and date
 * and owns the active total; the register sorts and pages only for display.
 */
export async function loadPaymentRegister(
  api: Pick<BillingApi, 'listPayments'>,
  filter: {
    partyId: string | null;
    fromDate: string | null;
    toDate: string | null;
  },
): Promise<PaymentRegisterData> {
  const limit = 200;
  const rows: Payment[] = [];
  const seen = new Set<string>();
  let first: PaymentPage | undefined;
  let offset = 0;
  while (true) {
    const page = await api.listPayments({ ...filter, offset, limit });
    first ??= page;
    if (
      page.totalRows !== first.totalRows ||
      page.activeTotalPaise !== first.activeTotalPaise ||
      page.rows.length > limit ||
      (offset < first.totalRows && !page.rows.length)
    )
      throw new Error(changed);
    for (const payment of page.rows) {
      if (seen.has(payment.id)) throw new Error(changed);
      seen.add(payment.id);
      rows.push(payment);
    }
    offset += page.rows.length;
    if (offset >= first.totalRows) break;
  }
  if (rows.length !== first.totalRows) throw new Error(changed);
  return {
    rows,
    totalRows: first.totalRows,
    activeTotalPaise: first.activeTotalPaise,
  };
}

export function paymentMethodLabel(payment: Payment) {
  return payment.sourceMode || payment.method;
}

export function paymentStatusLabel(payment: Payment) {
  return payment.status === 'ACTIVE'
    ? 'Active'
    : payment.status === 'REVERSED'
      ? 'Reversed'
      : payment.status;
}

/**
 * The bills a receipt paid, sorted by number: Rust gives them by internal id,
 * which looks like a random order. A bill without a known number is "Bill".
 */
export function paidBills(
  payment: Payment,
  billNumber: (invoiceId: string) => string | undefined,
) {
  return [
    ...payment.allocations
      .map((row) => ({
        id: row.invoiceId,
        name: billNumber(row.invoiceId) ?? 'Bill',
        amountPaise: row.amountPaise,
      }))
      .sort((left, right) =>
        left.name.localeCompare(right.name, undefined, { numeric: true }),
      ),
    ...(payment.openingAllocations ?? []).map((row) => ({
      id: row.openingReceivableId,
      name: 'Opening balance',
      amountPaise: row.amountPaise,
    })),
  ];
}

function compare(left: Payment, right: Payment, field: PaymentSortField) {
  if (field === 'PARTY') return left.partyName.localeCompare(right.partyName);
  if (field === 'METHOD')
    return paymentMethodLabel(left).localeCompare(paymentMethodLabel(right));
  if (field === 'STATUS') return left.status.localeCompare(right.status);
  if (field === 'AMOUNT') {
    // Display ordering only, exact even above Number.MAX_SAFE_INTEGER.
    const a = BigInt(left.amountPaise),
      b = BigInt(right.amountPaise);
    return a < b ? -1 : a > b ? 1 : 0;
  }
  return (
    left.paymentDate.localeCompare(right.paymentDate) ||
    left.createdAt.localeCompare(right.createdAt) ||
    left.id.localeCompare(right.id)
  );
}

/** Sorted copy; ties keep Rust order (newest first). */
export function sortPayments(
  rows: Payment[],
  sort: { field: PaymentSortField; descending: boolean },
) {
  return [...rows].sort(
    (left, right) =>
      (sort.descending ? -1 : 1) * compare(left, right, sort.field),
  );
}

/** Register CSV: header, one row per receipt, then the Rust active total. */
export function paymentRegisterRows(
  rows: Payment[],
  activeTotalPaise: string,
  invoiceLabel: (invoiceId: string) => string,
): string[][] {
  const active = rows.filter((payment) => payment.status === 'ACTIVE').length;
  return [
    [
      'Sr. No.',
      'Receipt date',
      'Party',
      'Receipt ID',
      'Amount',
      'Method',
      'Reference',
      'Status',
      'Allocations',
      'Source',
      'Notes',
      'Reversed at',
      'Reversal reason',
    ],
    ...rows.map((payment, index) => [
      String(index + 1),
      displayDate(payment.paymentDate),
      payment.partyName,
      payment.id,
      rupees(payment.amountPaise),
      paymentMethodLabel(payment),
      payment.reference,
      paymentStatusLabel(payment),
      [
        ...payment.allocations.map(
          (row) => `${invoiceLabel(row.invoiceId)}: ${rupees(row.amountPaise)}`,
        ),
        ...(payment.openingAllocations ?? []).map(
          (row) =>
            `Opening receivable ${row.openingReceivableId}: ${rupees(row.amountPaise)}`,
        ),
      ].join('; '),
      payment.imported ? 'Imported' : 'Desktop',
      payment.notes,
      payment.reversedAt ?? '',
      payment.reversalReason ?? '',
    ]),
    [
      `Total (${active} active)`,
      '',
      '',
      '',
      rupees(activeTotalPaise),
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
    ],
  ];
}
