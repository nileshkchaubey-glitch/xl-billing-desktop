import { expect, it, vi } from 'vitest';
import type { InvoiceSummary } from '../../../../../packages/contracts';
import { salesRowMenu } from './salesRowMenu';
import { duplicateInvoiceInput } from '../invoice-entry/duplicateInvoice';
import { record } from '../invoice-entry/InvoiceEditor.fixtures';

const summary: InvoiceSummary = {
  id: 'inv-1',
  invoiceNumber: 'INV-1',
  invoiceDate: '2026-12-01',
  partyName: 'Synthetic Party',
  status: 'ISSUED',
  totalPaise: '10500',
  receivedPaise: '0',
  balancePaise: '10500',
};

function labels(row: InvoiceSummary) {
  return salesRowMenu(row, {
    onOpenInvoice: vi.fn(),
    onInvoiceAction: vi.fn(),
    onQuickPayInvoice: vi.fn(),
  }).map((entry) => entry.label);
}

it('lists every action for an unpaid issued invoice', () => {
  expect(labels(summary)).toEqual([
    'Open invoice',
    'Edit invoice',
    'Receive payment',
    'Print',
    'Duplicate',
    'View history',
    'Cancel invoice',
    'Move to Recycle Bin',
  ]);
});

it('hides edit, cancel and delete once any payment is received', () => {
  expect(
    labels({ ...summary, receivedPaise: '100', balancePaise: '10400' }),
  ).toEqual([
    'Open invoice',
    'Receive payment',
    'Print',
    'Duplicate',
    'View history',
  ]);
});

it('keeps cancelled and imported invoices read-only', () => {
  expect(
    labels({ ...summary, status: 'CANCELLED', balancePaise: '0' }),
  ).toEqual(['Open invoice', 'Print', 'Duplicate', 'View history']);
  expect(labels({ ...summary, imported: true })).toEqual([
    'Open invoice',
    'Receive payment',
    'Print',
    'View history',
  ]);
});

it('sends the chosen action with the row invoice id', () => {
  const onInvoiceAction = vi.fn();
  const menu = salesRowMenu(summary, {
    onOpenInvoice: vi.fn(),
    onInvoiceAction,
  });
  menu.find((entry) => entry.label === 'Duplicate')?.onSelect();
  expect(onInvoiceAction).toHaveBeenCalledWith('inv-1', 'duplicate');
});

it('copies party, lines, rates and discount into a new unsaved sale dated today', () => {
  const copy = duplicateInvoiceInput(
    { ...record, dueDate: '2026-12-31', receivedPaise: '500' },
    '2026-12-13',
  );
  expect(copy).toMatchObject({
    partyId: record.partyId,
    invoiceDate: '2026-12-13',
    dueDate: null,
    notes: record.notes,
    discount: { kind: 'AMOUNT', value: record.discountPaise },
    receivedPaise: '0',
    paymentMethod: 'Cash',
  });
  expect(copy.lines).toEqual(
    record.lines.map(({ itemId, packs, qty, ratePaise }) => ({
      itemId,
      packs,
      qty,
      ratePaise,
    })),
  );
  expect(copy.idempotencyKey).not.toBe(
    duplicateInvoiceInput(record, '2026-12-13').idempotencyKey,
  );
});
