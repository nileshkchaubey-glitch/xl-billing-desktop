import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import type { Payment } from '../../../../../packages/contracts';
import { ReceiptPrintPreview } from './ReceiptPrintPreview';
import { makeApi, party } from '../invoice-entry/InvoiceEditor.fixtures';

it('shows immutable saved receipt details for user-reviewed print/PDF', async () => {
  const receipt: Payment = {
    id: 'synthetic-receipt',
    idempotencyKey: 'key',
    partyId: party.id,
    partyName: party.name,
    paymentDate: '2026-10-20',
    amountPaise: '12500',
    method: 'UPI',
    reference: 'UTR-123',
    notes: 'Test paid',
    status: 'ACTIVE',
    reversedAt: null,
    reversalReason: null,
    createdAt: '2026-10-20T00:00:00Z',
    allocations: [{ invoiceId: 'inv-1', amountPaise: '12500' }],
    openingAllocations: [],
  };
  const onClose = vi.fn();
  const exportVisiblePdf = vi.fn().mockResolvedValue(null);
  render(
    <ReceiptPrintPreview
      api={makeApi({ exportVisiblePdf })}
      receipt={receipt}
      onClose={onClose}
    />,
  );
  const sheet = await screen.findByRole('article', {
    name: 'Saved payment receipt',
  });
  expect(sheet).toHaveTextContent('Synthetic Party');
  expect(sheet).toHaveTextContent('₹125.00');
  expect(sheet).toHaveTextContent('UTR-123');
  expect(sheet).toHaveTextContent('inv-1');
  expect(
    screen.getByRole('button', { name: 'Print / Save PDF…' }),
  ).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Save PDF…' }));
  expect(exportVisiblePdf).toHaveBeenCalledWith(
    'RECEIPT',
    'XL-Receipt-2026-10-20-synthetic-receipt.pdf',
  );
  await userEvent.click(screen.getByRole('button', { name: 'Close' }));
  expect(onClose).toHaveBeenCalledOnce();
});
