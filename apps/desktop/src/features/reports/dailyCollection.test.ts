import { expect, it, vi } from 'vitest';
import type { Payment } from '../../../../../packages/contracts';
import { makeApi, party } from '../invoice-entry/InvoiceEditor.fixtures';
import { dailyCollection } from './dailyCollection';

const base: Payment = {
  id: 'cash-1',
  partyId: party.id,
  partyName: party.name,
  idempotencyKey: 'synthetic-cash-1',
  paymentDate: '2026-10-21',
  amountPaise: '9007199254740993',
  method: 'Cash',
  reference: '',
  notes: '',
  allocations: [],
  status: 'ACTIVE',
  reversedAt: null,
  reversalReason: null,
  createdAt: '2026-10-21T11:00:00Z',
};
const upi = {
  ...base,
  id: 'upi-1',
  method: 'UPI' as const,
  paymentDate: '2026-10-22',
  amountPaise: '1000',
};
const bank = {
  ...base,
  id: 'bank-1',
  method: 'Bank' as const,
  paymentDate: '2026-10-22',
  amountPaise: '500',
};
const other = {
  ...base,
  id: 'other-1',
  method: 'Other' as const,
  paymentDate: '2026-10-22',
  amountPaise: '200',
};
const reversed = {
  ...base,
  id: 'reversed-1',
  status: 'REVERSED' as const,
  paymentDate: '2026-10-21',
  amountPaise: '777',
  reversedAt: '2026-10-23T10:00:00Z',
};

const filter = {
  fromDate: '2026-10-21',
  toDate: '2026-10-22',
  partyId: party.id,
};
const amount = '9007199254742693'; // 9007199254740993 + 1000 + 500 + 200

it('groups exact paise by original receipt date and method, excluding reversals', async () => {
  const listPayments = vi
    .fn()
    .mockResolvedValueOnce({
      rows: [base, reversed],
      totalRows: 5,
      activeTotalPaise: amount,
    })
    .mockResolvedValueOnce({
      rows: [upi, bank, other],
      totalRows: 5,
      activeTotalPaise: amount,
    })
    .mockResolvedValueOnce({
      rows: [base, reversed],
      totalRows: 5,
      activeTotalPaise: amount,
    });
  const result = await dailyCollection(makeApi({ listPayments }), filter);
  expect(result.days.map((row) => row.date)).toEqual([
    '2026-10-22',
    '2026-10-21',
  ]);
  expect(result.days[0]).toEqual({
    date: '2026-10-22',
    Cash: 0n,
    UPI: 1000n,
    Bank: 500n,
    Other: 200n,
    total: 1700n,
    reversed: 0n,
    activeCount: 3,
    reversedCount: 0,
  });
  expect(result.days[1].Cash).toBe(9007199254740993n);
  expect(result.days[1].reversed).toBe(777n);
  expect(result.totals.total).toBe(9007199254742693n);
  expect(result.totals.reversedCount).toBe(1);
  expect(result.totals.activeCount).toBe(4);
  expect(result.receiptCount).toBe(5);
  expect(listPayments).toHaveBeenNthCalledWith(1, {
    ...filter,
    offset: 0,
    limit: 200,
  });
  expect(listPayments).toHaveBeenNthCalledWith(2, {
    ...filter,
    offset: 2,
    limit: 200,
  });
});

it('returns an empty result without inventing sales or amounts', async () => {
  const listPayments = vi.fn().mockResolvedValue({
    rows: [],
    totalRows: 0,
    activeTotalPaise: '0',
  });
  const summary = await dailyCollection(makeApi({ listPayments }), filter);
  expect(summary.days).toEqual([]);
  expect(summary.totals.total).toBe(0n);
  expect(summary.totals.activeCount).toBe(0);
});

it('rejects changed pages, duplicate identities, date leakage and native total mismatch', async () => {
  for (const pages of [
    [
      { rows: [base], totalRows: 2, activeTotalPaise: base.amountPaise },
      { rows: [], totalRows: 2, activeTotalPaise: base.amountPaise },
    ],
    [
      { rows: [base], totalRows: 2, activeTotalPaise: base.amountPaise },
      { rows: [base], totalRows: 2, activeTotalPaise: base.amountPaise },
    ],
    [{ rows: [base], totalRows: 1, activeTotalPaise: '0' }],
    [
      {
        rows: [{ ...base, paymentDate: '2026-10-20' }],
        totalRows: 1,
        activeTotalPaise: base.amountPaise,
      },
    ],
    [
      {
        rows: [{ ...base, partyId: 'unrelated-party' }],
        totalRows: 1,
        activeTotalPaise: base.amountPaise,
      },
    ],
    [
      { rows: [base], totalRows: 1, activeTotalPaise: base.amountPaise },
      {
        rows: [{ ...base, status: 'REVERSED' }],
        totalRows: 1,
        activeTotalPaise: base.amountPaise,
      },
    ],
  ]) {
    const listPayments = vi.fn();
    for (const page of pages) listPayments.mockResolvedValueOnce(page);
    await expect(
      dailyCollection(makeApi({ listPayments }), filter),
    ).rejects.toThrow('Receipt data changed during collection summary.');
  }
});

it('rejects an inverted date range without making an API call', async () => {
  const listPayments = vi.fn();
  await expect(
    dailyCollection(makeApi({ listPayments }), {
      ...filter,
      fromDate: '2026-10-23',
    }),
  ).rejects.toThrow('Choose a valid From and To date.');
  expect(listPayments).not.toHaveBeenCalled();
});
