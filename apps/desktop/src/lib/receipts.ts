import type {
  BillingApi,
  Payment,
  PaymentPage,
} from '../../../../packages/contracts';

// Reads of saved receipts that Payment-In and the Party statement share.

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
