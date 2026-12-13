import type { Invoice, InvoiceInput } from '../../../../../packages/contracts';

/**
 * A New Sale form filled from an existing invoice. It is only a starting
 * point: nothing is saved until the user saves it, and Rust recalculates
 * every amount. The new bill gets today's date, no due date and no payment.
 */
export function duplicateInvoiceInput(
  invoice: Invoice,
  today: string,
): InvoiceInput {
  return {
    idempotencyKey: crypto.randomUUID(),
    partyId: invoice.partyId,
    invoiceDate: today,
    dueDate: null,
    notes: invoice.notes,
    lines: invoice.lines.map(({ itemId, packs, qty, ratePaise }) => ({
      itemId,
      packs,
      qty,
      ratePaise,
    })),
    discount: { kind: 'AMOUNT', value: invoice.discountPaise },
    receivedPaise: '0',
    paymentMethod: 'Cash',
  };
}
