import type { Payment } from '../../../../../packages/contracts';
import { displayDate, rupees } from '../../lib/money';
import { paymentMethodLabel } from '../../lib/receipts';

export type PaymentSortField =
  'DATE' | 'PARTY' | 'AMOUNT' | 'METHOD' | 'STATUS';

export function paymentStatusLabel(payment: Payment) {
  return payment.status === 'ACTIVE'
    ? 'Active'
    : payment.status === 'REVERSED'
      ? 'Reversed'
      : payment.status;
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
