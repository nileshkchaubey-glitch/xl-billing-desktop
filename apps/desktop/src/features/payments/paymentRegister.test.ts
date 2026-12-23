import { expect, it, vi } from 'vitest';
import type { ListFilter, Payment } from '../../../../../packages/contracts';
import { loadPaymentRegister } from '../../lib/receipts';
import { paymentRegisterRows, sortPayments } from './paymentRegister';

function receipt(index: number, overrides: Partial<Payment> = {}): Payment {
  const day = String((index % 28) + 1).padStart(2, '0');
  return {
    id: `receipt-${String(index).padStart(3, '0')}`,
    partyId: 'party-1',
    partyName: 'Synthetic Traders',
    idempotencyKey: `key-${index}`,
    amountPaise: String(index * 100 + 1),
    paymentDate: `2026-11-${day}`,
    method: 'Cash',
    reference: `REF-${index}`,
    notes: '',
    allocations: [],
    status: 'ACTIVE',
    reversalReason: null,
    reversedAt: null,
    createdAt: `2026-11-${day}T10:00:${String(index % 60).padStart(2, '0')}`,
    ...overrides,
  };
}

/** Fake Rust list: filters, pages, and totals active receipts over every match. */
function rustList(all: Payment[]) {
  return vi.fn(async (filter: ListFilter) => {
    const matching = all.filter(
      (payment) =>
        (!filter.partyId || payment.partyId === filter.partyId) &&
        (!filter.fromDate || payment.paymentDate >= filter.fromDate) &&
        (!filter.toDate || payment.paymentDate <= filter.toDate),
    );
    return {
      rows: matching.slice(filter.offset, filter.offset + filter.limit),
      totalRows: matching.length,
      activeTotalPaise: matching
        .filter((payment) => payment.status === 'ACTIVE')
        .reduce((sum, payment) => sum + BigInt(payment.amountPaise), 0n)
        .toString(),
    };
  });
}

it('loads every matching page from Rust and keeps the Rust active total', async () => {
  const all = Array.from({ length: 450 }, (_, index) =>
    receipt(index + 1, index % 10 === 0 ? { status: 'REVERSED' } : {}),
  );
  const listPayments = rustList(all);
  const result = await loadPaymentRegister(
    { listPayments },
    { partyId: null, fromDate: null, toDate: null },
  );
  expect(listPayments).toHaveBeenCalledTimes(3);
  expect(listPayments.mock.calls.map(([filter]) => filter.offset)).toEqual([
    0, 200, 400,
  ]);
  expect(result.rows).toHaveLength(450);
  expect(result.totalRows).toBe(450);
  const active = all
    .filter((payment) => payment.status === 'ACTIVE')
    .reduce((sum, payment) => sum + BigInt(payment.amountPaise), 0n);
  expect(result.activeTotalPaise).toBe(active.toString());
});

it('passes the date range to Rust', async () => {
  const listPayments = rustList([
    receipt(1, { paymentDate: '2026-11-01' }),
    receipt(2, { paymentDate: '2026-11-15' }),
  ]);
  const result = await loadPaymentRegister(
    { listPayments },
    { partyId: 'party-1', fromDate: '2026-11-10', toDate: '2026-11-30' },
  );
  expect(listPayments).toHaveBeenCalledWith({
    partyId: 'party-1',
    fromDate: '2026-11-10',
    toDate: '2026-11-30',
    offset: 0,
    limit: 200,
  });
  expect(result.rows.map((payment) => payment.id)).toEqual(['receipt-002']);
  expect(result.activeTotalPaise).toBe('201');
});

it('refuses a list that changes while pages load', async () => {
  const listPayments = vi
    .fn()
    .mockResolvedValueOnce({
      rows: Array.from({ length: 200 }, (_, index) => receipt(index + 1)),
      totalRows: 201,
      activeTotalPaise: '999',
    })
    .mockResolvedValueOnce({
      rows: [receipt(500)],
      totalRows: 202,
      activeTotalPaise: '999',
    });
  await expect(
    loadPaymentRegister(
      { listPayments },
      { partyId: null, fromDate: null, toDate: null },
    ),
  ).rejects.toThrow('Receipt history changed while loading');
});

it('sorts for display only and keeps Rust order on ties', () => {
  const rows = [
    receipt(1, { amountPaise: '9007199254740993', partyName: 'B' }),
    receipt(2, { amountPaise: '9007199254740992', partyName: 'A' }),
    receipt(3, { amountPaise: '5', partyName: 'A' }),
  ];
  expect(
    sortPayments(rows, { field: 'AMOUNT', descending: false }).map(
      (row) => row.id,
    ),
  ).toEqual(['receipt-003', 'receipt-002', 'receipt-001']);
  expect(
    sortPayments(rows, { field: 'PARTY', descending: false }).map(
      (row) => row.id,
    ),
  ).toEqual(['receipt-002', 'receipt-003', 'receipt-001']);
  expect(rows.map((row) => row.id)).toEqual([
    'receipt-001',
    'receipt-002',
    'receipt-003',
  ]);
});

it('builds CSV rows with every receipt and the Rust active total last', () => {
  const rows = [
    receipt(1, {
      amountPaise: '15050',
      paymentDate: '2026-11-03',
      method: 'UPI',
      allocations: [{ invoiceId: 'invoice-1', amountPaise: '10000' }],
      openingAllocations: [
        { openingReceivableId: 'opening-1', amountPaise: '5050' },
      ],
    }),
    receipt(2, {
      amountPaise: '2500',
      paymentDate: '2026-11-02',
      status: 'REVERSED',
      imported: true,
      sourceMode: 'Cheque',
    }),
  ];
  const csv = paymentRegisterRows(rows, '15050', (id) =>
    id === 'invoice-1' ? 'SYN/001' : id,
  );
  expect(csv).toEqual([
    [
      'Sr. No.',
      'Receipt date',
      'Party',
      'Receipt ID',
      'Amount',
      'Method',
      'Reference',
      'Status',
      'Allocations',
      'Source',
      'Notes',
      'Reversed at',
      'Reversal reason',
    ],
    [
      '1',
      '03/11/2026',
      'Synthetic Traders',
      'receipt-001',
      '150.50',
      'UPI',
      'REF-1',
      'Active',
      'SYN/001: 100.00; Opening receivable opening-1: 50.50',
      'Desktop',
      '',
      '',
      '',
    ],
    [
      '2',
      '02/11/2026',
      'Synthetic Traders',
      'receipt-002',
      '25.00',
      'Cheque',
      'REF-2',
      'Reversed',
      '',
      'Imported',
      '',
      '',
      '',
    ],
    ['Total (1 active)', '', '', '', '150.50', '', '', '', '', '', '', '', ''],
  ]);
});
