import { describe, expect, it } from 'vitest';
import { record, party } from '../invoice-entry/InvoiceEditor.fixtures';
import { eligibleInvoices, priorityDues, rankItems } from './insightMetrics';

describe('local smart insights from native saved records', () => {
  it('ranks by exact quantity and displays line value without pretending to calculate profit', () => {
    const current = {
      ...record,
      invoiceDate: '2026-10-21',
      lines: [{ ...record.lines[0], finalQty: '12.125', amountPaise: '4500' }],
    };
    const rows = rankItems([current], '2026-10-17', '2026-09-23', '2026-10-23');
    expect(rows).toMatchObject([
      {
        id: 'i1',
        qty7: 12125000n,
        qty30: 12125000n,
        amount7: 4500n,
        amount30: 4500n,
      },
    ]);
  });
  it('ignores cancelled/future invoices and does not double count their items', () => {
    expect(
      rankItems(
        [
          { ...record, status: 'CANCELLED' },
          { ...record, invoiceDate: '2026-10-24' },
        ],
        '2026-10-17',
        '2026-09-23',
        '2026-10-23',
      ),
    ).toEqual([]);
  });
  it('selects only issued invoice summaries inside the range', () => {
    expect(
      eligibleInvoices(
        [
          {
            id: record.id,
            invoiceDate: record.invoiceDate,
            invoiceNumber: record.invoiceNumber,
            partyName: record.partyName,
            status: record.status,
            totalPaise: record.totalPaise,
            receivedPaise: record.receivedPaise,
            balancePaise: record.balancePaise,
          },
          {
            id: 'future',
            invoiceDate: '2026-11-01',
            invoiceNumber: record.invoiceNumber,
            partyName: record.partyName,
            status: record.status,
            totalPaise: record.totalPaise,
            receivedPaise: record.receivedPaise,
            balancePaise: record.balancePaise,
          },
        ],
        '2026-10-01',
        '2026-10-31',
      ),
    ).toHaveLength(1);
  });
  it('alerts for overdue due dates and high balance, using existing outstanding values', () => {
    const rows = priorityDues(
      [{ ...party, outstandingPaise: '1000000' }],
      [{ partyId: party.id, dueDate: '2026-10-20', balancePaise: '500000' }],
      '2026-10-23',
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].overduePaise).toBe(500000n);
    expect(rows[0].highBalance).toBe(true);
  });
  it('does not call a paid-but-current invoice overdue', () => {
    expect(
      priorityDues(
        [{ ...party, outstandingPaise: '1000' }],
        [{ partyId: party.id, dueDate: '2026-10-01', balancePaise: '0' }],
        '2026-10-23',
      ),
    ).toEqual([]);
  });
});
