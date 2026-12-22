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

export function invoicePaymentTone(
  status: ReturnType<typeof invoicePaymentStatus>,
): 'neutral' | 'success' | 'warning' | 'info' {
  switch (status) {
    case 'Paid':
      return 'success';
    case 'Partially paid':
      return 'warning';
    case 'Unpaid':
      return 'info';
    default:
      return 'neutral';
  }
}

/** Status label colours of the 0.3.0 style (#122); screens move to it one by one. */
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
