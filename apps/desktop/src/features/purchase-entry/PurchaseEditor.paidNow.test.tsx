import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type {
  BillingApi,
  PurchaseInput,
} from '../../../../../packages/contracts';
import App from '../../app/App';
import { openPage } from '../../app/testNavigation';
import { item } from '../invoice-entry/InvoiceEditor.fixtures';
import { purchaseApi, savedBill, supplier } from './purchaseEntry.fixtures';

// Paid now, supplier To pay and Quick Pay on New Purchase (#101).

type User = ReturnType<typeof userEvent.setup>;

function api(overrides: Partial<BillingApi> = {}) {
  return purchaseApi({
    supplierToPay: vi.fn().mockResolvedValue({
      supplierId: supplier.id,
      supplierName: supplier.name,
      purchasesPaise: '125000',
      openingPaise: '0',
      paidPaise: '0',
      toPayPaise: '125000',
    }),
    createPurchase: vi.fn().mockImplementation(async (input: PurchaseInput) => {
      const bill = savedBill(input);
      const paid = input.paidNow?.amountPaise ?? '0';
      return {
        ...bill,
        paidPaise: paid,
        toPayPaise: (BigInt(bill.totalPaise) - BigInt(paid)).toString(),
      };
    }),
    ...overrides,
  });
}

async function openWithLine(billing: BillingApi): Promise<User> {
  const user = userEvent.setup();
  render(<App api={billing} />);
  await screen.findByRole('heading', { name: 'New Sale' });
  await openPage(user, 'New Purchase');
  await screen.findByRole('heading', { name: 'New Purchase' });
  const lookup = screen.getByRole('combobox', { name: 'Supplier' });
  await user.click(lookup);
  await user.type(lookup, supplier.name);
  await user.keyboard('{Enter}');
  await user.click(screen.getByRole('combobox', { name: 'Item 1' }));
  await user.keyboard(item.name);
  await user.keyboard('{Enter}');
  const qty = screen.getByRole('textbox', { name: 'Qty 1' });
  await user.clear(qty);
  await user.type(qty, '5');
  const rate = screen.getByRole('textbox', { name: 'Rate 1' });
  await user.clear(rate);
  await user.type(rate, '2');
  await waitFor(() =>
    expect(screen.getByTestId('purchase-total')).toHaveTextContent('₹10.00'),
  );
  return user;
}

describe('New Purchase Paid now (#101)', () => {
  it("shows the supplier's To pay from Rust in the header", async () => {
    const billing = api();
    await openWithLine(billing);
    expect(billing.supplierToPay).toHaveBeenCalledWith(supplier.id);
    expect(await screen.findByText('₹1,250.00')).toBeVisible();
    expect(
      screen.getByText(/To pay/, { selector: '.purchase-supplier-to-pay' }),
    ).toBeVisible();
  });

  it('Enter moves Round-off → Paid now → Method → Reference', async () => {
    const user = await openWithLine(api());
    await user.click(screen.getByRole('textbox', { name: 'Round-off (₹)' }));
    await user.keyboard('{Enter}');
    expect(screen.getByRole('textbox', { name: 'Paid now (₹)' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(
      screen.getByRole('combobox', { name: 'Paid now method' }),
    ).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(
      screen.getByRole('textbox', { name: 'Paid now reference' }),
    ).toHaveFocus();
  });

  it('Enter goes on from Discount to the Save button, so nothing is added to the discount (#227)', async () => {
    const billing = api();
    const user = await openWithLine(billing);
    await user.keyboard('{F4}');
    const discount = screen.getByRole('textbox', { name: 'Discount' });
    expect(discount).toHaveFocus();
    await user.keyboard('1{Enter}');
    const charges = screen.getByRole('textbox', { name: 'Other charges (₹)' });
    expect(charges).toHaveFocus();
    await user.keyboard('2{Enter}');
    expect(discount).toHaveValue('1');
    expect(charges).toHaveValue('2');
    expect(
      screen.getByRole('textbox', { name: 'Round-off (₹)' }),
    ).toHaveFocus();
    await user.keyboard('{Enter}{Enter}{Enter}');
    const reference = screen.getByRole('textbox', {
      name: 'Paid now reference',
    });
    expect(reference).toHaveFocus();
    const save = screen.getByRole('button', { name: 'Save purchase F8' });
    // A held Enter stays where it is and never reaches or presses Save.
    fireEvent.keyDown(reference, { key: 'Enter', repeat: true });
    expect(reference).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(save).toHaveFocus();
    expect(fireEvent.keyDown(save, { key: 'Enter', repeat: true })).toBe(false);
    expect(billing.createPurchase).not.toHaveBeenCalled();
    // The name of the charge is one box back.
    await user.click(
      screen.getByRole('textbox', { name: 'Other charges label' }),
    );
    await user.keyboard('Freight{Enter}');
    expect(charges).toHaveFocus();
  });

  it('sends Paid now with its method and reference and shows the balance', async () => {
    const billing = api();
    const user = await openWithLine(billing);
    expect(screen.getByTestId('purchase-balance')).toHaveTextContent('₹10.00');
    await user.type(screen.getByRole('textbox', { name: 'Paid now (₹)' }), '4');
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Paid now method' }),
      'UPI',
    );
    await user.type(
      screen.getByRole('textbox', { name: 'Paid now reference' }),
      ' UPI-9 ',
    );
    expect(screen.getByTestId('purchase-balance')).toHaveTextContent('₹6.00');
    await user.keyboard('{F8}');
    await screen.findByRole('heading', { name: 'Purchase saved' });
    expect(vi.mocked(billing.createPurchase).mock.calls[0][0]).toMatchObject({
      paidNow: { amountPaise: '400', method: 'UPI', reference: 'UPI-9' },
    });
    expect(screen.getByText('Paid now')).toBeVisible();
    expect(screen.getByTestId('purchase-saved-to-pay')).toHaveTextContent(
      '₹6.00',
    );
  });

  it('sends no paidNow when nothing is paid and warns above the total', async () => {
    const billing = api();
    const user = await openWithLine(billing);
    await user.type(
      screen.getByRole('textbox', { name: 'Paid now (₹)' }),
      '11',
    );
    expect(screen.getByText('Paid now is more than the total.')).toBeVisible();
    const paid = screen.getByRole('textbox', { name: 'Paid now (₹)' });
    await user.clear(paid);
    await user.type(paid, '0');
    await user.keyboard('{F8}');
    await screen.findByRole('heading', { name: 'Purchase saved' });
    expect(
      vi.mocked(billing.createPurchase).mock.calls[0][0],
    ).not.toHaveProperty('paidNow');
  });

  it('Quick Pay opens Payment-Out with the saved bill read again and prefilled', async () => {
    const billing = api({
      supplierOpenBills: vi.fn().mockResolvedValue([
        {
          kind: 'PURCHASE',
          id: 'bill-PUR/2026-27/000001',
          reference: 'PUR/2026-27/000001',
          supplierBillNo: null,
          date: '2026-12-20',
          dueDate: null,
          totalPaise: '1000',
          paidPaise: '0',
          duePaise: '1000',
        },
      ]),
    });
    const user = await openWithLine(billing);
    await user.keyboard('{F8}');
    await screen.findByRole('heading', { name: 'Purchase saved' });
    await user.click(
      screen.getByRole('button', { name: 'Quick Pay this bill' }),
    );
    expect(
      await screen.findByRole('heading', { name: 'Payment-Out', level: 1 }),
    ).toBeVisible();
    expect(
      await screen.findByText('Quick Pay: PUR/2026-27/000001 · To pay ₹10.00'),
    ).toBeVisible();
    expect(billing.supplierOpenBills).toHaveBeenCalledWith(supplier.id);
    expect(screen.getByRole('textbox', { name: 'Amount (₹)' })).toHaveValue(
      '10.00',
    );
    expect(
      screen.getByRole('textbox', { name: 'Pay now for PUR/2026-27/000001' }),
    ).toHaveValue('10.00');
  });
});
