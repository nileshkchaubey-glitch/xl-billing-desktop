import type {
  Invoice,
  InvoiceSummary,
  Party,
} from '../../../../../packages/contracts';

export interface ItemVelocity {
  id: string;
  name: string;
  unit: string;
  qty7: bigint;
  qty30: bigint;
  amount7: bigint;
  amount30: bigint;
}

function quantityInMillionths(value: string): bigint {
  const parts = /^(\d+)(?:\.(\d{1,6}))?$/.exec(value);
  if (!parts) throw new Error('Unsupported saved quantity precision');
  return BigInt(parts[1]) * 1000000n + BigInt((parts[2] ?? '').padEnd(6, '0'));
}

export function rankItems(
  invoices: readonly Invoice[],
  from7: string,
  from30: string,
  through: string,
): ItemVelocity[] {
  const map = new Map<string, ItemVelocity>();
  for (const invoice of invoices) {
    if (
      invoice.status !== 'ISSUED' ||
      invoice.invoiceDate < from30 ||
      invoice.invoiceDate > through
    )
      continue;
    for (const line of invoice.lines) {
      // Never assign unresolved legacy lines to an invented Item identity.
      if (!line.itemId) continue;
      const key = line.itemId;
      const row = map.get(key) ?? {
        id: key,
        name: line.itemName,
        unit: line.unit,
        qty7: 0n,
        qty30: 0n,
        amount7: 0n,
        amount30: 0n,
      };
      const qty = quantityInMillionths(line.finalQty);
      const amount = BigInt(line.amountPaise);
      row.qty30 += qty;
      row.amount30 += amount;
      if (invoice.invoiceDate >= from7) {
        row.qty7 += qty;
        row.amount7 += amount;
      }
      map.set(key, row);
    }
  }
  return [...map.values()].sort((a, b) =>
    a.qty30 === b.qty30
      ? a.amount30 === b.amount30
        ? a.name.localeCompare(b.name)
        : a.amount30 > b.amount30
          ? -1
          : 1
      : a.qty30 > b.qty30
        ? -1
        : 1,
  );
}

export function eligibleInvoices(
  rows: readonly InvoiceSummary[],
  from: string,
  through: string,
) {
  return rows.filter(
    (row) =>
      row.status === 'ISSUED' &&
      row.invoiceDate >= from &&
      row.invoiceDate <= through,
  );
}

export interface PriorityDue {
  party: Party;
  overduePaise: bigint;
  highBalance: boolean;
}
export function priorityDues(
  parties: readonly Party[],
  receivables: ReadonlyArray<{
    partyId: string;
    dueDate: string | null;
    balancePaise: string;
  }>,
  asOf: string,
  highBalancePaise = 1000000n,
): PriorityDue[] {
  const overdue = new Map<string, bigint>();
  for (const row of receivables) {
    if (row.dueDate && row.dueDate < asOf && BigInt(row.balancePaise) > 0n)
      overdue.set(
        row.partyId,
        (overdue.get(row.partyId) ?? 0n) + BigInt(row.balancePaise),
      );
  }
  return parties
    .filter((party) => BigInt(party.outstandingPaise) > 0n)
    .map((party) => ({
      party,
      overduePaise: overdue.get(party.id) ?? 0n,
      highBalance: BigInt(party.outstandingPaise) >= highBalancePaise,
    }))
    .filter((x) => x.overduePaise > 0n || x.highBalance)
    .sort((a, b) =>
      a.overduePaise === b.overduePaise
        ? BigInt(a.party.outstandingPaise) > BigInt(b.party.outstandingPaise)
          ? -1
          : 1
        : a.overduePaise > b.overduePaise
          ? -1
          : 1,
    );
}
