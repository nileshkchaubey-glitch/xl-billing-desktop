import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import App from '../../app/App';
import { openPage } from '../../app/testNavigation';
import { detailOf, purchasesApi, registerRows } from './purchases.fixtures';

// Quick Pay from the purchase page (#101): Payment-Out opens with the
// supplier and this bill, its due read again from Rust.
it('Quick Pay on the purchase page opens Payment-Out with the bill prefilled', async () => {
  const user = userEvent.setup();
  const row = registerRows[0];
  const api = purchasesApi(registerRows, {
    supplierOpenBills: vi.fn().mockResolvedValue([
      {
        kind: 'PURCHASE',
        id: row.id,
        reference: row.purchaseNumber,
        supplierBillNo: row.supplierBillNo,
        date: row.billDate,
        dueDate: null,
        totalPaise: row.totalPaise,
        paidPaise: '0',
        duePaise: '4000',
      },
    ]),
  });
  render(<App api={api} />);
  await screen.findByRole('heading', { name: 'New Sale' });
  await openPage(user, 'Purchases');
  await user.click(
    await screen.findByRole('button', {
      name: `Open purchase ${row.purchaseNumber}`,
    }),
  );
  await screen.findByRole('heading', { name: row.purchaseNumber });
  await user.click(screen.getByRole('button', { name: 'Quick Pay' }));
  expect(
    await screen.findByRole('heading', { name: 'Payment-Out', level: 1 }),
  ).toBeVisible();
  // The due shown is the fresh one (₹40.00), not the page's ₹100.00.
  expect(
    await screen.findByText(`Quick Pay: ${row.purchaseNumber} · To pay ₹40.00`),
  ).toBeVisible();
  expect(api.supplierOpenBills).toHaveBeenCalledWith(row.supplierId);
  expect(screen.getByRole('textbox', { name: 'Amount (₹)' })).toHaveValue(
    '40.00',
  );
});

it('has no Quick Pay on a paid or cancelled purchase', async () => {
  const user = userEvent.setup();
  const paid = detailOf(registerRows[0]);
  paid.purchase = { ...paid.purchase, paidPaise: '82100', toPayPaise: '0' };
  const api = purchasesApi(registerRows, {
    getPurchase: vi
      .fn()
      .mockImplementation(async (id: string) =>
        id === 'pur-1'
          ? paid
          : detailOf(registerRows.find((row) => row.id === id)!),
      ),
  });
  render(<App api={api} />);
  await screen.findByRole('heading', { name: 'New Sale' });
  await openPage(user, 'Purchases');
  for (const row of [registerRows[0], registerRows[2]]) {
    await user.click(
      await screen.findByRole('button', {
        name: `Open purchase ${row.purchaseNumber}`,
      }),
    );
    await screen.findByRole('heading', { name: row.purchaseNumber });
    expect(screen.queryByRole('button', { name: 'Quick Pay' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Back to Purchases' }));
  }
});
