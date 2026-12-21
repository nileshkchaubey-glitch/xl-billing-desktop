import type {
  BillingApi,
  PaymentOutMethod,
  SupplierDue,
  SupplierPayment,
  SupplierPaymentFilter,
  SupplierPaymentInput,
  SupplierPaymentPage,
} from '../../../../../packages/contracts';
import { displayDate, money, parseRupees, rupees } from '../../lib/money';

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

function paiseOrZero(text: string): bigint {
  return text.trim() ? BigInt(parseRupees(text.trim())) : 0n;
}

/**
 * "Allocate oldest first": fills the rows in the order Rust gave them
 * (oldest first, opening first on the same day) until the amount is used.
 * Never runs by itself; only on the button or Alt+A.
 */
export function allocateOldestFirst(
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

export interface AllocationSummary {
  amount: bigint;
  allocated: bigint;
  /** Amount − allocated; negative when over-allocated. */
  left: bigint;
  /** Save is allowed only when this is true. */
  equal: boolean;
}

/** Preview of the typed allocations; null while some text is not money. */
export function allocationSummary(
  amount: string,
  allocations: Record<string, string>,
): AllocationSummary | null {
  try {
    const total = paiseOrZero(amount);
    const allocated = Object.values(allocations).reduce(
      (sum, value) => sum + paiseOrZero(value),
      0n,
    );
    return {
      amount: total,
      allocated,
      left: total - allocated,
      equal: total > 0n && allocated === total,
    };
  } catch {
    return null;
  }
}

export interface PaymentOutForm {
  supplierId: string;
  paymentDate: string;
  amount: string;
  method: PaymentOutMethod;
  reference: string;
  notes: string;
  allocations: Record<string, string>;
}

/**
 * The Payment-Out as Rust receives it (without the request key). Each
 * allocation carries the due the screen showed, so Rust refuses it when the
 * bill changed since (stale due).
 */
export function buildPaymentOut(
  form: PaymentOutForm,
  dues: SupplierDue[],
): Omit<SupplierPaymentInput, 'idempotencyKey'> {
  if (!form.supplierId) throw new Error('Select a Supplier');
  if (!form.paymentDate) throw new Error('Enter the payment date');
  let amountPaise: string;
  try {
    amountPaise = parseRupees(form.amount.trim());
  } catch {
    throw new Error('Amount must be a positive amount with up to 2 decimals');
  }
  if (BigInt(amountPaise) <= 0n)
    throw new Error('Enter an amount greater than zero');
  const allocations = dues.flatMap((due) => {
    const text = form.allocations[dueKey(due)]?.trim() ?? '';
    if (!text) return [];
    let paise: string;
    try {
      paise = parseRupees(text);
    } catch {
      throw new Error(
        `Pay now for ${due.reference} must be a positive amount with up to 2 decimals`,
      );
    }
    if (BigInt(paise) === 0n) return [];
    return [
      {
        kind: due.kind,
        targetId: due.id,
        amountPaise: paise,
        expectedDuePaise: due.duePaise,
      },
    ];
  });
  for (const key of Object.keys(form.allocations))
    if (
      form.allocations[key]?.trim() &&
      !dues.some((due) => dueKey(due) === key)
    )
      throw new Error('Open bills changed. Review allocations before saving.');
  const allocated = allocations.reduce(
    (sum, row) => sum + BigInt(row.amountPaise),
    0n,
  );
  if (!allocations.length || allocated !== BigInt(amountPaise))
    throw new Error(
      `Allocate exactly ${money(amountPaise)} before saving (allocated ${money(allocated)})`,
    );
  return {
    supplierId: form.supplierId,
    paymentDate: form.paymentDate,
    amountPaise,
    method: form.method,
    reference: form.reference.trim(),
    notes: form.notes.trim(),
    allocations,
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
