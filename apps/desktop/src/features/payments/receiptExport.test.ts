import { expect, it, vi } from 'vitest';
import type { Payment } from '../../../../../packages/contracts';
import { makeApi, party } from '../invoice-entry/InvoiceEditor.fixtures';
import { receiptHistoryCsv } from './receiptExport';

const first: Payment = {
  id: 'receipt-1',
  idempotencyKey: 'synthetic-1',
  partyId: party.id,
  partyName: '=Synthetic café',
  paymentDate: '2026-10-20',
  amountPaise: '9007199254740993',
  method: 'Bank',
  reference: '+UTR123',
  notes: 'Paid "twice"? No',
  status: 'ACTIVE',
  reversedAt: null,
  reversalReason: null,
  createdAt: '2026-10-20T10:00:00Z',
  allocations: [{ invoiceId: 'invoice-1', amountPaise: '9007199254740993' }],
  openingAllocations: [],
};
const second: Payment = {
  ...first,
  id: 'receipt-2',
  reference: 'Counter',
  status: 'REVERSED',
  reversedAt: '2026-10-21T12:00:00Z',
  reversalReason: 'Synthetic correction',
  amountPaise: '100',
  allocations: [],
  openingAllocations: [
    { openingReceivableId: 'opening-1', amountPaise: '100' },
  ],
};

it('exports all receipts, exact paise, allocations and reversed history safely', async () => {
  const listPayments = vi
    .fn()
    .mockResolvedValueOnce({
      rows: [first],
      totalRows: 2,
      activeTotalPaise: first.amountPaise,
    })
    .mockResolvedValueOnce({
      rows: [second],
      totalRows: 2,
      activeTotalPaise: first.amountPaise,
    })
    .mockResolvedValueOnce({
      rows: [first],
      totalRows: 2,
      activeTotalPaise: first.amountPaise,
    });
  const csv = await receiptHistoryCsv(makeApi({ listPayments }), party.id);
  expect(csv).toContain('"9007199254740993"');
  expect(csv).toContain('"\'=Synthetic café"');
  expect(csv).toContain('"\'+UTR123"');
  expect(csv).toContain('"invoice-1: 9007199254740993"');
  expect(csv).toContain('"opening-1: 100"');
  expect(csv).toContain('"REVERSED"');
  expect(csv).toContain('"Synthetic correction"');
  expect(csv).toContain('"Paid ""twice""? No"');
  expect(listPayments).toHaveBeenNthCalledWith(1, {
    partyId: party.id,
    fromDate: null,
    toDate: null,
    limit: 200,
    offset: 0,
  });
  expect(listPayments).toHaveBeenNthCalledWith(2, {
    partyId: party.id,
    fromDate: null,
    toDate: null,
    limit: 200,
    offset: 1,
  });
});

it('rejects changing receipt pagination and changed first-page rows', async () => {
  for (const pages of [
    [
      { rows: [first], totalRows: 2 },
      { rows: [], totalRows: 2 },
    ],
    [
      { rows: [first], totalRows: 2 },
      { rows: [first], totalRows: 2 },
    ],
    [
      { rows: [first], totalRows: 1 },
      { rows: [{ ...first, status: 'REVERSED' }], totalRows: 1 },
    ],
  ]) {
    const listPayments = vi.fn();
    pages.forEach((result) => listPayments.mockResolvedValueOnce(result));
    await expect(
      receiptHistoryCsv(makeApi({ listPayments }), party.id),
    ).rejects.toThrow('Receipt history changed during export');
  }
});

it('rejects a receipt from a different Party when exporting one Party', async () => {
  const listPayments = vi.fn().mockResolvedValue({
    rows: [{ ...first, partyId: 'other-party' }],
    totalRows: 1,
  });
  await expect(
    receiptHistoryCsv(makeApi({ listPayments }), party.id),
  ).rejects.toThrow('Receipt history changed during export');
});
