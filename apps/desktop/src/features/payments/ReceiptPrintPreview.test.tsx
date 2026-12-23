import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import type { Payment } from '../../../../../packages/contracts';
import { ReceiptPrintPreview } from './ReceiptPrintPreview';
import { ShopContext } from '../../components/shop';
import { makeApi, party } from '../invoice-entry/InvoiceEditor.fixtures';

const shop = {
  id: 'shop',
  name: 'Synthetic Shop',
  address: '42 Example Market',
  phone: '0000000000',
};

it('shows the shop, the bill number and no internal code on the receipt', async () => {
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
    allocations: [
      { invoiceId: 'inv-1', amountPaise: '10000' },
      { invoiceId: 'inv-unknown', amountPaise: '1500' },
    ],
    openingAllocations: [
      { openingReceivableId: 'opening-1', amountPaise: '1000' },
    ],
  };
  const onClose = vi.fn();
  const exportVisiblePdf = vi.fn().mockResolvedValue(null);
  render(
    <ShopContext.Provider value={shop}>
      <ReceiptPrintPreview
        api={makeApi({ exportVisiblePdf })}
        receipt={receipt}
        billNumber={(id) => (id === 'inv-1' ? 'XL/2026-27/000001' : undefined)}
        onClose={onClose}
      />
    </ShopContext.Provider>,
  );
  const sheet = await screen.findByRole('article', {
    name: 'Saved payment receipt',
  });
  expect(sheet).toHaveTextContent('Synthetic Party');
  expect(sheet).toHaveTextContent('₹125.00');
  expect(sheet).toHaveTextContent('UTR-123');
  expect(sheet).toHaveTextContent('Synthetic Shop');
  expect(sheet).toHaveTextContent('42 Example Market');
  expect(sheet).toHaveTextContent('Phone: 0000000000');
  expect(sheet).toHaveTextContent('Date: 20/10/2026');
  expect(screen.getAllByRole('row').map((row) => row.textContent)).toEqual([
    'Bill no.Amount paid',
    'Bill₹15.00',
    'XL/2026-27/000001₹100.00',
    'Opening balance₹10.00',
  ]);
  for (const code of ['synthetic-receipt', 'inv-', 'opening-1', 'XL Billing'])
    expect(sheet).not.toHaveTextContent(code);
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
