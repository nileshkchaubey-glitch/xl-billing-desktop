import type {
  BillingApi,
  Party,
  ReportRow,
} from '../../../../../packages/contracts';
import { priorityDues } from '../../lib/priorityDues';
import { periodDays } from './dashboardPeriod';
import type { DueParty } from './reminder';

const isOpen = (row: ReportRow) =>
  (row.kind === 'INVOICE' || row.kind === 'OPENING') &&
  BigInt(row.balancePaise) > 0n;

export type DashboardDues = NonNullable<
  Awaited<ReturnType<typeof dashboardInsights>>
>;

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
  const open = new Map<string, ReportRow[]>();
  const partyIds = new Set(parties.map((party) => party.id));
  for (const row of rows) {
    if (!isOpen(row)) continue;
    if (!partyIds.has(row.partyId))
      throw new Error(
        'Party list changed. Reopen Dashboard to refresh insights.',
      );
    const own = open.get(row.partyId);
    if (own) own.push(row);
    else open.set(row.partyId, [row]);
  }
  // Use the same as-of report for both overdue and outstanding, rather than
  // comparing historical invoice balances to a different bootstrap snapshot.
  const reportParties = parties.map((party) => ({
    ...party,
    outstandingPaise: String(
      (open.get(party.id) ?? []).reduce(
        (sum, row) => sum + BigInt(row.balancePaise),
        0n,
      ),
    ),
  }));
  const priorities = priorityDues(
    reportParties,
    rows.filter((row) => row.kind === 'INVOICE'),
    today,
  );
  const overdue = priorities.filter((row) => row.overduePaise > 0n);
  return {
    overdueCount: overdue.length,
    outstandingCount: open.size,
    overduePaise: overdue.reduce((sum, row) => sum + row.overduePaise, 0n),
    list: priorities.map(({ party, overduePaise }): DueParty => {
      const own = [...(open.get(party.id) ?? [])].sort((a, b) =>
        (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999'),
      );
      // The same rule as priorityDues: only a bill can be late.
      const late = own.filter(
        (row) => row.kind === 'INVOICE' && row.dueDate && row.dueDate < today,
      );
      return {
        id: party.id,
        name: party.name,
        phone: party.phone,
        duePaise: party.outstandingPaise,
        latePaise: overduePaise,
        lateDays: late[0]?.dueDate
          ? periodDays({ fromDate: late[0].dueDate, toDate: today }) - 1
          : 0,
        bills: (late.length ? late : own).map((row) => ({
          // The customer reads this name in the reminder.
          reference: row.kind === 'OPENING' ? 'Old balance' : row.reference,
          dueDate: row.dueDate,
          balancePaise: row.balancePaise,
        })),
      };
    }),
  };
}
