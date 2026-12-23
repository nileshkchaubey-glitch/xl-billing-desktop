import { describe, expect, it, vi } from 'vitest';
import type {
  FinancialReport,
  Party,
  ReportRow,
} from '../../../../../packages/contracts';
import { makeApi, party } from '../invoice-entry/InvoiceEditor.fixtures';
import { dashboardInsights } from './dashboardInsights';
import { priorityDues } from '../../lib/priorityDues';

const today = '2026-10-29';
const parties: Party[] = ['a', 'b', 'c', 'd', 'e'].map((id) => ({
  ...party,
  id,
  name: `Party ${id}`,
  outstandingPaise: '999999999',
}));
export function row(
  id: string,
  partyId: string,
  balancePaise = '100',
  dueDate: string | null = '2026-10-28',
  kind = 'INVOICE',
  date = '2026-10-01',
): ReportRow {
  return {
    id,
    partyId,
    partyName: `Party ${partyId}`,
    date,
    reference: id,
    kind,
    debitPaise: '10000',
    creditPaise: '0',
    balancePaise,
    dueDate,
    agingBucket: '',
  };
}
export function page(
  rows: ReportRow[],
  totalRows = rows.length,
  datasetToken = 'stable',
): FinancialReport {
  return {
    rows,
    totalRows,
    datasetToken,
    debitPaise: '0',
    creditPaise: '0',
    balancePaise: '0',
    openingBalancePaise: '0',
    closingBalancePaise: '0',
  };
}
describe('dashboard native receivable priorities', () => {
  it('groups partially paid invoices by party, ranks three distinct parties and separates unpaid from overdue', async () => {
    const rows = [
      row('1', 'a', '200'),
      row('2', 'a', '300'),
      row('3', 'b', '400'),
      row('4', 'c', '300'),
      row('5', 'd', '200'),
      row('6', 'e', '1000000', null, 'OPENING'),
      row('7', 'e', '100', today),
      row('8', 'd', '0'),
      row('9', 'd', '-100'),
    ];
    const api = makeApi({
      financialReport: vi.fn().mockResolvedValue(page(rows)),
    });
    const result = await dashboardInsights(api, parties, today, () => true);
    // Late parties first, then the one with a big due that is not late.
    expect(result?.list.map((x) => x.id)).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(result?.list[0]).toMatchObject({
      latePaise: 500n,
      lateDays: 1,
      duePaise: '500',
    });
    expect(result?.list[0].bills.map((bill) => bill.reference)).toEqual([
      '1',
      '2',
    ]);
    expect(result?.list[4]).toMatchObject({
      latePaise: 0n,
      lateDays: 0,
      duePaise: '1000100',
    });
    expect(result?.list[4].bills.map((bill) => bill.reference)).toEqual([
      '7',
      'Old balance',
    ]);
    expect(result?.overdueCount).toBe(4);
    expect(result?.outstandingCount).toBe(5);
    expect(result?.overduePaise).toBe(1400n);
  });
  it('never calls an opening or a bill of today late; shows high outstanding only when none overdue', async () => {
    const api = makeApi({
      financialReport: vi
        .fn()
        .mockResolvedValue(
          page([
            row('1', 'b', '1000000', null, 'OPENING'),
            row('2', 'a', '200', null, 'INVOICE', today),
          ]),
        ),
    });
    const result = await dashboardInsights(api, parties, today, () => true);
    expect(result?.overdueCount).toBe(0);
    expect(result?.list.map((x) => [x.id, x.latePaise])).toEqual([['b', 0n]]);
  });
  it('counts a bill without a due date as late from the day after its bill date', async () => {
    const api = makeApi({
      financialReport: vi
        .fn()
        .mockResolvedValue(
          page([
            row('old', 'a', '900', null, 'OPENING', '2026-01-01'),
            row('paid', 'a', '0', null, 'INVOICE', '2026-09-01'),
            row('later', 'a', '400', '2026-11-05', 'INVOICE', '2026-09-01'),
            row('dated', 'a', '300', '2026-10-28', 'INVOICE', '2026-10-01'),
            row('cash', 'a', '200', null, 'INVOICE', '2026-10-26'),
            row('yesterday', 'b', '100', null, 'INVOICE', '2026-10-28'),
            row('today', 'c', '100', null, 'INVOICE', today),
          ]),
        ),
    });
    const result = await dashboardInsights(api, parties, today, () => true);
    expect(
      result?.list.map((x) => [x.id, x.latePaise, x.lateDays, x.duePaise]),
    ).toEqual([
      ['a', 500n, 3, '1800'],
      ['b', 100n, 1, '100'],
    ]);
    // The oldest late bill first, by the day it had to be paid.
    expect(result?.list[0].bills).toEqual([
      {
        reference: 'cash',
        billDate: '2026-10-26',
        dueDate: null,
        balancePaise: '200',
      },
      {
        reference: 'dated',
        billDate: '2026-10-01',
        dueDate: '2026-10-28',
        balancePaise: '300',
      },
    ]);
    expect(result?.overduePaise).toBe(600n);
  });
  it('breaks exact priority ties by party ID regardless of input order', () => {
    const ranked = priorityDues(
      [...parties]
        .reverse()
        .map((p) => ({ ...p, outstandingPaise: '1000000' })),
      [],
      today,
    );
    expect(ranked.map((x) => x.party.id)).toEqual(['a', 'b', 'c', 'd', 'e']);
  });
  it('deduplicates party identities and rejects a report whose party bootstrap is stale', async () => {
    const api = makeApi({
      financialReport: vi.fn().mockResolvedValue(page([row('1', 'a')])),
    });
    const result = await dashboardInsights(
      api,
      [...parties, parties[0]],
      today,
      () => true,
    );
    expect(result?.overdueCount).toBe(1);
    expect(result?.list).toHaveLength(1);
    await expect(dashboardInsights(api, [], today, () => true)).rejects.toThrow(
      'Party list changed',
    );
  });
  it('counts a bill dated later in the due, but not as late', async () => {
    const api = makeApi({
      financialReport: vi
        .fn()
        .mockResolvedValue(
          page([
            row('old', 'a', '300'),
            row('ahead', 'a', '500', null, 'INVOICE', '2026-12-01'),
            row('big', 'b', '1000000', null, 'INVOICE', '2026-12-01'),
          ]),
        ),
    });
    const result = await dashboardInsights(api, parties, today, () => true);
    expect(result).toMatchObject({
      overdueCount: 1,
      outstandingCount: 2,
      overduePaise: 300n,
    });
    expect(result?.list).toMatchObject([
      {
        id: 'a',
        duePaise: '800',
        askPaise: '300',
        latePaise: 300n,
        lateDays: 1,
        bills: [{ reference: 'old' }],
      },
    ]);
    // Party b has only a bill of a later day: nothing to ask for yet.
    expect(result?.list).toHaveLength(1);
  });
  it('reads all pages, including overdue rows beyond page one, of everything saved now and with exact offsets', async () => {
    const first = Array.from({ length: 200 }, (_, i) =>
      row(String(i), 'a', '100', null, 'INVOICE', today),
    );
    const api = makeApi({
      financialReport: vi
        .fn()
        .mockResolvedValueOnce(page(first, 201))
        .mockResolvedValueOnce(page([row('last', 'b', '250')], 201)),
    });
    const result = await dashboardInsights(api, parties, today, () => true);
    expect(result?.list.map((x) => x.id)).toEqual(['b']);
    expect(api.financialReport).toHaveBeenLastCalledWith({
      kind: 'RECEIVABLES',
      partyId: null,
      fromDate: null,
      toDate: null,
      // Not today: a bill or receipt dated later counts too, as on Parties.
      asOfDate: '9998-12-31',
      offset: 200,
      limit: 200,
    });
  });
  it.each(['token', 'count', 'duplicate', 'empty', 'cap'])(
    'rejects %s failures without returning partial rankings',
    async (failure) => {
      const first = page([row('1', 'a')], 2);
      const second =
        failure === 'token'
          ? page([row('2', 'b')], 2, 'changed')
          : failure === 'count'
            ? page([row('2', 'b')], 3)
            : failure === 'duplicate'
              ? page([row('1', 'a')], 2)
              : page([], 2);
      const api = makeApi({
        financialReport: vi
          .fn()
          .mockResolvedValueOnce(failure === 'cap' ? page([], 20001) : first)
          .mockResolvedValueOnce(second),
      });
      await expect(
        dashboardInsights(api, parties, today, () => true),
      ).rejects.toThrow();
    },
  );
  it('stops pagination when the caller scope becomes stale', async () => {
    let active = true;
    const api = makeApi({
      financialReport: vi.fn().mockImplementation(async () => {
        active = false;
        return page([row('1', 'a')], 2);
      }),
    });
    expect(
      await dashboardInsights(api, parties, today, () => active),
    ).toBeNull();
    expect(api.financialReport).toHaveBeenCalledOnce();
  });
});
