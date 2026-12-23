import type {
  InvoiceSummary,
  Payment,
  ReportRow,
} from '../../../../../packages/contracts';
import { paidBills, paymentMethodLabel } from '../payments/paymentRegister';

const KINDS: Record<string, string> = {
  INVOICE: 'Bill',
  RECEIPT: 'Receipt',
  REVERSAL: 'Receipt reversed',
  OPENING: 'Opening balance',
  NON_CASH_DISCOUNT: 'Discount',
  SOURCE_CANCELLED_OR_DELETED: 'Bill cancelled',
};

/** Kind of a Party statement row in simple words. */
export function partyRowLabel(kind: string) {
  return KINDS[kind] ?? kind.replaceAll('_', ' ').toLowerCase();
}

/**
 * What a customer reads beside the kind: the bill number, or for a receipt how
 * it was paid and for which bills. The reference that Rust gives for a receipt
 * is an internal code, so it never goes on paper.
 */
export function paperReference(
  row: ReportRow,
  payments: Payment[],
  invoices: InvoiceSummary[],
): string {
  if (row.kind === 'OPENING') return '';
  if (row.kind !== 'RECEIPT' && row.kind !== 'REVERSAL') return row.reference;
  const id = row.id.replace(/^reversal:/, '');
  const payment = payments.find((entry) => entry.id === id);
  if (!payment) return '';
  return [
    paymentMethodLabel(payment),
    payment.reference.trim(),
    paidBills(
      payment,
      (billId) => invoices.find((bill) => bill.id === billId)?.invoiceNumber,
    )
      .map(({ name }) => name)
      .join(', '),
  ]
    .filter(Boolean)
    .join(' · ');
}
