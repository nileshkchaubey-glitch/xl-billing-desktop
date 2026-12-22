import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { UserEvent } from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import {
  business,
  item,
  makeApi,
  party,
  record,
} from '../features/invoice-entry/InvoiceEditor.fixtures';
import App from './App';
import { openPage } from './testNavigation';

// #157: Back from a bill to Payment-In after a Quick Pay (₹105.00 bill).
const buyer = { ...party, id: 'p2', name: 'Demo Traders' };
const other = { ...record, id: 'inv2', invoiceNumber: 'XL/2026-27/0002' };

async function openApp() {
  const user = userEvent.setup();
  let received = 0n;
  const first = () => ({
    ...record,
    receivedPaise: String(received),
    balancePaise: String(BigInt(record.totalPaise) - received),
  });
  const api = makeApi({
    bootstrap: vi.fn(async () => ({
      business,
      parties: [party, buyer],
      items: [item],
      invoices: [first(), other].map((bill) => ({ ...bill, imported: false })),
      draft: null,
    })),
    getInvoice: vi.fn(async (id: string) =>
      id === other.id ? other : first(),
    ),
    financialReport: vi.fn(async () => ({
      rows: [first(), other].map((bill) => ({
        id: bill.id,
        kind: 'INVOICE',
        date: bill.invoiceDate,
        reference: bill.invoiceNumber,
        balancePaise: bill.balancePaise,
      })),
      totalRows: 2,
    })) as never,
    createPayment: vi.fn(async (input) => {
      received += BigInt(input.amountPaise);
      return { ...input, partyName: party.name };
    }) as never,
  });
  render(<App api={api} />);
  await screen.findByRole('heading', { name: 'New Sale' });
  return { user, api };
}
const amount = () => screen.getByLabelText('Receipt amount (₹)');
const page = (name: string) => screen.findByRole('heading', { level: 1, name });

/** Ctrl+K, bill number, Enter: works from any page. */
async function findBill(user: UserEvent, number: string) {
  await user.keyboard('{Control>}k{/Control}');
  await user.keyboard(`${number}{Enter}`);
  await screen.findByRole('heading', { name: number });
}

async function quickPay(user: UserEvent) {
  await openPage(user, 'Pending Payments');
  await page('Pending Payments');
  await user.click(
    await screen.findByRole('button', {
      name: `Invoice actions for ${record.invoiceNumber}`,
    }),
  );
  await user.click(screen.getByRole('menuitem', { name: 'Receive payment' }));
  await waitFor(() => expect(amount()).toHaveValue('105.00'));
}

it('opens an empty form after the Quick Pay was saved, so F8 cannot save it twice', async () => {
  const { user, api } = await openApp();
  await quickPay(user);
  await user.clear(amount());
  await user.type(amount(), '40{Alt>}a{/Alt}{F8}');
  await screen.findByText(`Receipt saved · ₹40.00 · ${party.name}`);
  // The saved line and an empty form stay on the page itself.
  expect(screen.getByText(`Last saved: ₹40.00 · ${party.name}`)).toBeVisible();
  await waitFor(() =>
    expect(screen.getByRole('combobox', { name: 'Party' })).toHaveFocus(),
  );

  await findBill(user, other.invoiceNumber);
  const reads = vi.mocked(api.financialReport).mock.calls.length;
  await user.click(screen.getByRole('button', { name: 'Back to Payment-In' }));
  await page('Payment-In');
  expect(screen.getByRole('combobox', { name: 'Party' })).toHaveValue('');
  expect(amount()).toHaveValue('');
  // No Party, so no unpaid bills are read that could fill the amount later.
  expect(api.financialReport).toHaveBeenCalledTimes(reads);
  await user.keyboard('{F8}');
  expect(api.createPayment).toHaveBeenCalledOnce();
});

it('keeps a Quick Pay that is not saved yet', async () => {
  const { user, api } = await openApp();
  await quickPay(user);
  await findBill(user, other.invoiceNumber);
  await user.click(screen.getByRole('button', { name: 'Back to Payment-In' }));
  await page('Payment-In');
  await waitFor(() => expect(amount()).toHaveValue('105.00'));
  expect(api.createPayment).not.toHaveBeenCalled();
});

it('does not bring back a Quick Pay after another Party was chosen', async () => {
  const { user } = await openApp();
  await quickPay(user);
  await user.keyboard('{F2}{Control>}a{/Control}demo{Enter}');
  expect(amount()).toHaveFocus();
  expect(amount()).toHaveValue('');
  await findBill(user, other.invoiceNumber);
  await user.click(screen.getByRole('button', { name: 'Back to Payment-In' }));
  await page('Payment-In');
  expect(screen.getByRole('combobox', { name: 'Party' })).toHaveValue('');
  expect(amount()).toHaveValue('');
});

it('Back and Esc do not go round between a bill and Payment-In', async () => {
  const { user } = await openApp();
  await findBill(user, record.invoiceNumber);
  await openPage(user, 'Payment-In');
  await page('Payment-In');
  await findBill(user, other.invoiceNumber);
  await user.click(screen.getByRole('button', { name: 'Back to Payment-In' }));
  await page('Payment-In');
  await user.keyboard('{Escape}');
  expect(await page('Sales')).toBeVisible();
});

it('Back and Esc do not go round when Payment-Out is on the way', async () => {
  const { user } = await openApp();
  await findBill(user, record.invoiceNumber);
  await openPage(user, 'Payment-Out');
  await page('Payment-Out');
  await openPage(user, 'Payment-In');
  await page('Payment-In');
  await findBill(user, other.invoiceNumber);
  await user.click(screen.getByRole('button', { name: 'Back to Payment-In' }));
  await page('Payment-In');
  await user.keyboard('{Escape}');
  await page('Payment-Out');
  await user.keyboard('{Escape}');
  expect(await page('Sales')).toBeVisible();
});
