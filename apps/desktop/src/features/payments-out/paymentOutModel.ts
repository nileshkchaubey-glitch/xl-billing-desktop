import type {
  BillingApi,
  PaymentOutMethod,
  SupplierDue,
  SupplierPayment,
  SupplierPaymentFilter,
  SupplierPaymentInput,
  SupplierPaymentPage,
} from '../../../../../packages/contracts';
import { displayDate, money, parseDisplayDate, rupees } from '../../lib/money';
import { matchBills, typedPaise } from '../../lib/paymentAmounts';

/**
 * Payment-Out screen helpers (#101). Rust owns every saved amount and
 * re-checks each allocation (FIN-15); these are form helpers and previews.
 */
export const PAYMENT_OUT_METHODS: readonly {
  value: PaymentOutMethod;
  label: string;
}[] = [
  { value: 'CASH', label: 'Cash' },
  { value: 'BANK', label: 'Bank' },
  { value: 'UPI', label: 'UPI' },
  { value: 'OTHER', label: 'Other' },
];

export function methodLabel(method: PaymentOutMethod): string {
  return (
    PAYMENT_OUT_METHODS.find((choice) => choice.value === method)?.label ??
    method
  );
}

/** One key per open bill or opening To pay row. */
export function dueKey(due: Pick<SupplierDue, 'kind' | 'id'>): string {
  return `${due.kind}:${due.id}`;
}

/**
 * "Fill oldest first": fills the rows in the order Rust gave them (oldest
 * first, opening first on the same day) until the amount is used. Never runs
 * by itself; only on the button or Alt+A.
 */
export function fillOldestFirst(
  dues: SupplierDue[],
  amountPaise: bigint,
): Record<string, string> {
  let left = amountPaise;
  const result: Record<string, string> = {};
  for (const due of dues) {
    const open = BigInt(due.duePaise);
    if (left <= 0n || open <= 0n) continue;
    const take = left < open ? left : open;
    result[dueKey(due)] = rupees(take);
    left -= take;
  }
  return result;
}

export interface PaymentOutForm {
  supplierId: string;
  /** DD/MM/YYYY as typed. */
  date: string;
  amount: string;
  method: PaymentOutMethod;
  reference: string;
  notes: string;
  allocations: Record<string, string>;
}

/** One short message for each field, shown under it (#134). */
export interface PaymentOutProblems {
  supplier?: string;
  amount?: string;
  date?: string;
  /** One message for each bill, by dueKey. */
  bills?: Record<string, string>;
  match?: string;
}

const NUMBER = 'Use numbers only, with up to 2 decimals.';

/**
 * Checks what is typed and gives the Payment-Out as Rust receives it (without
 * the request key). The full amount must match bills: no advance. Each bill
 * carries the due the screen showed, so Rust refuses it when the bill changed
 * since (stale due).
 */
export function checkPaymentOut(
  form: PaymentOutForm,
  dues: SupplierDue[],
  duesReady: boolean,
):
  | { problems: PaymentOutProblems }
  | {
      problems: null;
      payment: Omit<SupplierPaymentInput, 'idempotencyKey'>;
    } {
  const problems: PaymentOutProblems = {};
  if (!form.supplierId) problems.supplier = 'Choose a supplier.';
  else if (!duesReady) problems.supplier = 'Unpaid bills are not loaded yet.';
  else if (!dues.length)
    problems.supplier = 'This supplier has no unpaid bills.';

  const paise = typedPaise(form.amount);
  const toPay = dues.reduce((sum, due) => sum + BigInt(due.duePaise), 0n);
  if (paise === null) problems.amount = NUMBER;
  else if (paise === 0n) problems.amount = 'Amount must be more than 0.';
  else if (!problems.supplier && paise > toPay)
    problems.amount = `Only ${money(toPay)} is due.`;

  let paymentDate = '';
  try {
    paymentDate = parseDisplayDate(form.date.trim());
  } catch {
    problems.date = 'Enter the date as DD/MM/YYYY.';
  }

  const wrong: Record<string, string> = {};
  // Only bills on the screen count, so nothing hidden can match the amount.
  const typed: Record<string, string> = {};
  const allocations = dues.flatMap((due) => {
    const key = dueKey(due);
    typed[key] = form.allocations[key] ?? '';
    const take = typedPaise(typed[key]);
    if (take === null) wrong[key] = NUMBER;
    else if (take > BigInt(due.duePaise))
      wrong[key] = `Only ${money(due.duePaise)} is due.`;
    return take
      ? [
          {
            kind: due.kind,
            targetId: due.id,
            amountPaise: take.toString(),
            expectedDuePaise: due.duePaise,
          },
        ]
      : [];
  });
  if (Object.keys(wrong).length) problems.bills = wrong;

  const match = matchBills(form.amount, typed);
  if (!Object.keys(problems).length && !match?.matched)
    problems.match = `Match the full amount to bills: ${match?.text}.`;
  if (Object.keys(problems).length) return { problems };

  return {
    problems: null,
    payment: {
      supplierId: form.supplierId,
      paymentDate,
      amountPaise: String(paise),
      method: form.method,
      reference: form.reference.trim(),
      notes: form.notes.trim(),
      allocations,
    },
  };
}

/** Keeps typed amounts only for rows whose due did not change. */
export function keepUnchangedAllocations(
  allocations: Record<string, string>,
  before: SupplierDue[],
  after: SupplierDue[],
): Record<string, string> {
  const kept: Record<string, string> = {};
  for (const due of after) {
    const key = dueKey(due);
    const old = before.find((row) => dueKey(row) === key);
    if (old && old.duePaise === due.duePaise && allocations[key])
      kept[key] = allocations[key];
  }
  return kept;
}

export interface PaymentOutRegisterData {
  rows: SupplierPayment[];
  totalRows: number;
  activeTotalPaise: string;
}

const changed = 'Payment-Out list changed while loading. Open it again.';

/** Every Payment-Out matching the Rust filter, page by page, in Rust order. */
export async function loadPaymentsOut(
  api: Pick<BillingApi, 'listPaymentsOut'>,
  filter: Omit<SupplierPaymentFilter, 'offset' | 'limit'>,
): Promise<PaymentOutRegisterData> {
  const limit = 200;
  const rows: SupplierPayment[] = [];
  const seen = new Set<string>();
  let first: SupplierPaymentPage | undefined;
  let offset = 0;
  while (true) {
    const page = await api.listPaymentsOut({ ...filter, offset, limit });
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
  return {
    rows,
    totalRows: first.totalRows,
    activeTotalPaise: first.activeTotalPaise,
  };
}

export type PaymentOutSortField =
  'DATE' | 'SUPPLIER' | 'AMOUNT' | 'METHOD' | 'STATUS';

function compare(
  left: SupplierPayment,
  right: SupplierPayment,
  field: PaymentOutSortField,
) {
  if (field === 'SUPPLIER')
    return left.supplierName.localeCompare(right.supplierName);
  if (field === 'METHOD') return left.method.localeCompare(right.method);
  if (field === 'STATUS') return left.status.localeCompare(right.status);
  if (field === 'AMOUNT') {
    const a = BigInt(left.amountPaise);
    const b = BigInt(right.amountPaise);
    return a < b ? -1 : a > b ? 1 : 0;
  }
  return (
    left.paymentDate.localeCompare(right.paymentDate) ||
    left.createdAt.localeCompare(right.createdAt) ||
    left.id.localeCompare(right.id)
  );
}

/** Sorted copy for display; ties keep Rust order. */
export function sortPaymentsOut(
  rows: SupplierPayment[],
  sort: { field: PaymentOutSortField; descending: boolean },
) {
  return [...rows].sort(
    (left, right) =>
      (sort.descending ? -1 : 1) * compare(left, right, sort.field),
  );
}

export function statusLabel(payment: Pick<SupplierPayment, 'status'>) {
  return payment.status === 'ACTIVE' ? 'Active' : 'Reversed';
}

export function sourceLabel(
  payment: Pick<SupplierPayment, 'source' | 'allocations'>,
) {
  return payment.source === 'PAID_NOW'
    ? `Paid now on ${payment.allocations[0]?.reference ?? 'purchase'}`
    : 'Payment-Out';
}

export function allocationText(payment: SupplierPayment): string {
  return payment.allocations
    .map((row) => `${row.reference}: ${rupees(row.amountPaise)}`)
    .join('; ');
}

/** Register CSV: header, one row per payment, then Rust's active total. */
export function paymentOutRows(
  rows: SupplierPayment[],
  activeTotalPaise: string,
): string[][] {
  const active = rows.filter((payment) => payment.status === 'ACTIVE').length;
  return [
    [
      'Sr. No.',
      'Payment date',
      'Supplier',
      'Amount',
      'Method',
      'Reference',
      'Status',
      'Allocations',
      'Source',
    ],
    ...rows.map((payment, index) => [
      String(index + 1),
      displayDate(payment.paymentDate),
      payment.supplierName,
      rupees(payment.amountPaise),
      methodLabel(payment.method),
      payment.reference,
      statusLabel(payment),
      allocationText(payment),
      sourceLabel(payment),
    ]),
    [
      `Total (${active} active)`,
      '',
      '',
      rupees(activeTotalPaise),
      '',
      '',
      '',
      '',
      '',
    ],
  ];
}
