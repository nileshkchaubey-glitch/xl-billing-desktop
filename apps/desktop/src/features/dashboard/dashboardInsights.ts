import type {
  BillingApi,
  Party,
  ReportRow,
} from '../../../../../packages/contracts';
import { LAST_DAY } from '../../lib/lastDay';
import { isLateBill, payBy } from '../../lib/lateBill';
import { priorityDues } from '../../lib/priorityDues';
import { periodDays } from './dashboardPeriod';
import type { DueParty } from './reminder';

const isOpen = (row: ReportRow) =>
  (row.kind === 'INVOICE' || row.kind === 'OPENING') &&
  BigInt(row.balancePaise) > 0n;

/** Sorts by the day to pay by; an old balance has none, so it comes last. */
const payByOrLast = (row: ReportRow) =>
  row.kind === 'INVOICE' ? payBy(row.dueDate, row.date) : '9999';

export type DashboardDues = NonNullable<
  Awaited<ReturnType<typeof dashboardInsights>>
>;

// Read a consistent native report in bounded pages; never rank a partial dataset.
// It has everything saved now, as on Parties; `today` only decides what is late.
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
      asOfDate: LAST_DAY,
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
  const priorities = priorityDues(reportParties, rows, today);
  const overdue = priorities.filter((row) => row.overduePaise > 0n);
  return {
    overdueCount: overdue.length,
    outstandingCount: open.size,
    overduePaise: overdue.reduce((sum, row) => sum + row.overduePaise, 0n),
    list: priorities.flatMap(({ party, overduePaise }): DueParty[] => {
      // Nobody is asked to pay a bill before its own date.
      const own = (open.get(party.id) ?? [])
        .filter((row) => row.kind === 'OPENING' || row.date <= today)
        .sort((a, b) => payByOrLast(a).localeCompare(payByOrLast(b)));
      if (!own.length) return [];
      const late = own.filter((row) => isLateBill(row, today));
      return [
        {
          id: party.id,
          name: party.name,
          phone: party.phone,
          duePaise: party.outstandingPaise,
          askPaise: String(
            own.reduce((sum, row) => sum + BigInt(row.balancePaise), 0n),
          ),
          latePaise: overduePaise,
          lateDays: late.length
            ? periodDays({ fromDate: payByOrLast(late[0]), toDate: today }) - 1
            : 0,
          bills: (late.length ? late : own).map((row) => ({
            // The customer reads this name in the reminder.
            reference: row.kind === 'OPENING' ? 'Old balance' : row.reference,
            billDate: row.kind === 'OPENING' ? null : row.date,
            dueDate: row.dueDate,
            balancePaise: row.balancePaise,
          })),
        },
      ];
    }),
  };
}
