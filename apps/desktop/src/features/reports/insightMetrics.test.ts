import { describe, expect, it } from 'vitest';
import { party } from '../invoice-entry/InvoiceEditor.fixtures';
import { priorityDues } from './insightMetrics';

describe('local priority dues based on native financial data', () => {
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
