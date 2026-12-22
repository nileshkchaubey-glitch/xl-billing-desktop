import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import type { SupplierDue } from '../../../../packages/contracts';
import {
  savedPayment,
  supplier,
} from '../features/payments-out/paymentOut.fixtures';
import {
  detailOf,
  purchasesApi,
  registerRows,
} from '../features/purchases/purchases.fixtures';
import App from './App';
import { openPage } from './testNavigation';

const bill = registerRows[0];
const due: SupplierDue = {
  kind: 'PURCHASE',
  id: bill.id,
  reference: bill.purchaseNumber,
  supplierBillNo: bill.supplierBillNo,
  date: bill.billDate,
  dueDate: null,
  totalPaise: '10000',
  paidPaise: '0',
  duePaise: '10000',
};

async function openApp() {
  const user = userEvent.setup();
  let paid = false;
  const api = purchasesApi(registerRows, {
    supplierOpenBills: vi.fn(async () => (paid ? [] : [due])),
    supplierToPay: vi.fn(async (supplierId: string) => ({
      supplierId,
      supplierName: supplier.name,
      purchasesPaise: '10000',
      openingPaise: '0',
      paidPaise: paid ? '10000' : '0',
      toPayPaise: paid ? '0' : '10000',
    })),
    createPaymentOut: vi.fn(async (input) => {
      paid = true;
      return savedPayment(input);
    }),
    listPaymentsOut: vi
      .fn()
      .mockResolvedValue({ rows: [], totalRows: 0, activeTotalPaise: '0' }),
    getPurchase: vi.fn(async () => {
      const detail = detailOf(bill);
      return {
        ...detail,
        purchase: {
          ...detail.purchase,
          paidPaise: paid ? '10000' : '0',
          toPayPaise: paid ? '0' : '10000',
        },
      };
    }),
  });
  render(<App api={api} />);
  await screen.findByRole('heading', { name: 'New Sale' });
  return { user, api };
}
const amount = () => screen.getByLabelText('Amount (₹)');
const page = (name: string) => screen.findByRole('heading', { level: 1, name });

it('Esc, Cancel and page links leave Payment-Out, and ask first only when something is typed', async () => {
  const { user } = await openApp();
  await openPage(user, 'Parties');
  await openPage(user, 'Payment-Out');
  // A chosen supplier alone is not typed work.
  await user.click(screen.getByRole('combobox', { name: 'Supplier' }));
  await user.keyboard(`${supplier.name.slice(0, 6)}{Enter}{Escape}`);
  expect(await page('Parties')).toBeVisible();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

  await openPage(user, 'Payment-Out');
  await user.type(amount(), '75{Escape}');
  expect(
    screen.getByRole('dialog', { name: 'Discard changes?' }),
  ).toHaveTextContent('This Payment-Out is not saved.');
  expect(screen.getByRole('button', { name: 'Keep editing' })).toHaveFocus();
  await user.keyboard('{Escape}');
  expect(amount()).toHaveValue('75');
  expect(amount()).toHaveFocus();
  await openPage(user, 'Home');
  await user.click(screen.getByRole('button', { name: 'Keep editing' }));
  expect(amount()).toHaveValue('75');
  await user.click(screen.getByRole('button', { name: 'Cancel' }));
  await user.click(screen.getByRole('button', { name: 'Discard' }));
  expect(await page('Parties')).toBeVisible();
  await openPage(user, 'Payment-Out');
  expect(amount()).toHaveValue('');
});

it('Quick Pay, save and Esc go back to the purchase with its new To pay', async () => {
  const { user, api } = await openApp();
  await openPage(user, 'Purchases');
  await user.click(
    await screen.findByRole('button', {
      name: `Open purchase ${bill.purchaseNumber}`,
    }),
  );
  await user.click(await screen.findByRole('button', { name: 'Quick Pay' }));
  await waitFor(() => expect(amount()).toHaveValue('100.00'));
  // The prefilled amount is not typed work; Payment-In opens at once.
  await openPage(user, 'Payment-In');
  await page('Payment-In');
  // Back opens an empty form, never the same Quick Pay again.
  await user.keyboard('{Escape}');
  await page('Payment-Out');
  expect(amount()).toHaveValue('');
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  await user.keyboard('{Escape}');
  await page(bill.purchaseNumber);
  await user.click(screen.getByRole('button', { name: 'Quick Pay' }));
  await waitFor(() => expect(amount()).toHaveValue('100.00'));
  await user.keyboard('{F8}');
  expect(await screen.findByText(/^Payment-Out saved · ₹100.00/)).toBeVisible();
  expect(api.createPaymentOut).toHaveBeenCalledOnce();
  await user.keyboard('{Escape}');
  await page(bill.purchaseNumber);
  expect(screen.queryByRole('button', { name: 'Quick Pay' })).toBeNull();
});

it('Esc does not go round between Payment-In and Payment-Out', async () => {
  const { user } = await openApp();
  await openPage(user, 'Parties');
  await openPage(user, 'Payment-In');
  await openPage(user, 'Payment-Out');
  await openPage(user, 'Payment-In');
  await user.keyboard('{Escape}');
  expect(await page('Parties')).toBeVisible();
});
