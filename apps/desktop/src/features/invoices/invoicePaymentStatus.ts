import type {
  Invoice,
  InvoiceSummary,
} from '../../../../../packages/contracts';

/** Read-only display state from saved Rust money and invoice lifecycle. */
export function invoicePaymentStatus(
  invoice: Pick<
    Invoice | InvoiceSummary,
    'status' | 'balancePaise' | 'totalPaise'
  >,
): 'Cancelled' | 'Paid' | 'Partially paid' | 'Unpaid' {
  if (invoice.status === 'CANCELLED') return 'Cancelled';
  const due = BigInt(invoice.balancePaise);
  if (due === 0n) return 'Paid';
  return due < BigInt(invoice.totalPaise) ? 'Partially paid' : 'Unpaid';
}

/** Status label colours (#122). */
export function invoiceStatusTone(
  status: ReturnType<typeof invoicePaymentStatus>,
) {
  return (
    {
      Paid: 'paid',
      'Partially paid': 'part',
      Unpaid: 'due',
      Cancelled: 'off',
    } as const
  )[status];
}
