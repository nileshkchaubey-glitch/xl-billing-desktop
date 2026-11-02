import type {
  BillingApi,
  Party,
  ReportRow,
} from '../../../../../packages/contracts';
import { priorityDues } from '../../lib/priorityDues';

// Read a consistent native report in bounded pages; never rank a partial dataset.
export async function dashboardInsights(
  api: BillingApi,
  parties: Party[],
  today: string,
  active: () => boolean,
) {
  const rows: ReportRow[] = [];
  const seen = new Set<string>();
  let token: string | undefined;
  let total: number | undefined;
  do {
    if (!active()) return null;
    const page = await api.financialReport({
      kind: 'RECEIVABLES',
      partyId: null,
      fromDate: null,
      toDate: null,
      asOfDate: today,
      offset: rows.length,
      limit: 200,
    });
    if (!active()) return null;
    if (page.totalRows > 20000)
      throw new Error(
        'Too many receivables for dashboard insights. Open Reports to review balances.',
      );
    if (
      !page.datasetToken ||
      (token && token !== page.datasetToken) ||
      (total !== undefined && total !== page.totalRows) ||
      !Number.isSafeInteger(page.totalRows) ||
      page.totalRows < 0 ||
      page.rows.length > 200 ||
      rows.length + page.rows.length > page.totalRows ||
      (!page.rows.length && rows.length < page.totalRows)
    )
      throw new Error('Receivables changed while reading. Retry insights.');
    token = page.datasetToken;
    total = page.totalRows;
    for (const row of page.rows) {
      const key = `${row.kind}:${row.id}`;
      if (seen.has(key))
        throw new Error('Receivables repeated while reading. Retry insights.');
      seen.add(key);
      rows.push(row);
    }
  } while (rows.length < total);
  const balances = new Map<string, bigint>();
  const partyIds = new Set(parties.map((party) => party.id));
  for (const row of rows) {
    if (row.kind !== 'INVOICE' && row.kind !== 'OPENING') continue;
    const balance = BigInt(row.balancePaise);
    if (balance > 0n && !partyIds.has(row.partyId))
      throw new Error(
        'Party list changed. Reopen Dashboard to refresh insights.',
      );
    if (balance > 0n)
      balances.set(row.partyId, (balances.get(row.partyId) ?? 0n) + balance);
  }
  // Use the same as-of report for both overdue and outstanding, rather than
  // comparing historical invoice balances to a different bootstrap snapshot.
  const reportParties = parties.map((party) => ({
    ...party,
    outstandingPaise: String(balances.get(party.id) ?? 0n),
  }));
  const priorities = priorityDues(
    reportParties,
    rows.filter((row) => row.kind === 'INVOICE'),
    today,
  );
  const overdue = priorities.filter((row) => row.overduePaise > 0n);
  return {
    today,
    overdueCount: overdue.length,
    outstandingCount: balances.size,
    outstandingPaise: [...balances.values()].reduce(
      (sum, value) => sum + value,
      0n,
    ),
    overduePaise: overdue.reduce((sum, row) => sum + row.overduePaise, 0n),
    suggestions: (overdue.length ? overdue : priorities).slice(0, 3),
  };
}
