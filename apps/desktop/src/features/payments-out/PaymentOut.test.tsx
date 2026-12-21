import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type {
  BillingApi,
  SupplierPaymentInput,
} from '../../../../../packages/contracts';
import { PageMemoryProvider } from '../../components/pageMemory';
import { PaymentOutPage } from './PaymentOutPage';
import {
  bothParty,
  customer,
  dues,
  listedPayment,
  olderBill,
  paymentOutApi,
  savedPayment,
  supplier,
} from './paymentOut.fixtures';

type User = ReturnType<typeof userEvent.setup>;

function renderPage(
  api: BillingApi,
  props: { initialSupplierId?: string; initialPurchaseId?: string } = {},
) {
  const user = userEvent.setup();
  const changed = vi.fn().mockResolvedValue(undefined);
  render(
    <PageMemoryProvider>
      <PaymentOutPage
        api={api}
        parties={[supplier, bothParty, customer]}
        onChanged={changed}
        onBusy={vi.fn()}
        {...props}
      />
    </PageMemoryProvider>,
  );
  return { user, changed };
}

async function chooseSupplier(user: User, name = supplier.name) {
  const lookup = screen.getByRole('combobox', { name: 'Supplier' });
  await user.click(lookup);
  await user.type(lookup, name);
  await user.keyboard('{Enter}');
  await screen.findByRole('textbox', {
    name: `Pay now for ${olderBill.reference}`,
  });
}

const saveButton = () =>
  screen.getByRole('button', { name: /Save Payment-Out/ });
const created = (api: BillingApi, call = 0) =>
  vi.mocked(api.createPaymentOut).mock.calls[call][0] as SupplierPaymentInput;

describe('Payment-Out', () => {
  it('shows the amber PAYMENT-OUT page and only Supplier and Both parties', async () => {
    const api = paymentOutApi();
    const { user } = renderPage(api);
    expect(
      screen.getByRole('heading', { name: 'Payment-Out', level: 1 }),
    ).toBeVisible();
    expect(
      screen.getByText('Payment-Out', { selector: '.work-chip' }),
    ).toBeVisible();
    const lookup = screen.getByRole('combobox', { name: 'Supplier' });
    expect(lookup).toHaveFocus();
    await user.click(lookup);
    const names = within(screen.getByRole('listbox'))
      .getAllByRole('option')
      .map((option) => option.textContent ?? '');
    expect(names.some((name) => name.includes(supplier.name))).toBe(true);
    expect(names.some((name) => name.includes(bothParty.name))).toBe(true);
    expect(names.some((name) => name.includes(customer.name))).toBe(false);
  });

  it('lists open bills oldest first, allocates only on Alt+A and saves with each due', async () => {
    const api = paymentOutApi();
    const { user, changed } = renderPage(api);
    await chooseSupplier(user);
    expect(await screen.findByText('₹2,300.00')).toBeVisible();
    const rows = within(
      screen.getByRole('region', { name: 'Open bills, oldest first' }),
    ).getAllByRole('row') as HTMLTableRowElement[];
    expect(rows.slice(1).map((row) => row.cells[1].textContent)).toEqual(
      dues.map((due) => due.reference),
    );
    expect(rows[2]).toHaveTextContent('S-11');
    expect(rows[2]).toHaveTextContent('₹1,200.00');
    expect(rows[2]).toHaveTextContent('₹1,000.00');

    await user.type(
      screen.getByRole('textbox', { name: 'Amount (₹)' }),
      '1200',
    );
    // Never automatic: nothing is allocated until Alt+A.
    expect(
      screen.getByRole('textbox', {
        name: `Pay now for ${olderBill.reference}`,
      }),
    ).toHaveValue('');
    expect(saveButton()).toBeDisabled();
    expect(
      screen.getByRole('status', { name: 'Allocation status' }),
    ).toHaveTextContent('Allocated ₹0.00 of ₹1,200.00 · ₹1,200.00 left');
    await user.keyboard('{Alt>}a{/Alt}');
    expect(
      screen.getByRole('textbox', { name: 'Pay now for Opening To pay' }),
    ).toHaveValue('500.00');
    expect(
      screen.getByRole('textbox', {
        name: `Pay now for ${olderBill.reference}`,
      }),
    ).toHaveValue('700.00');
    expect(
      screen.getByRole('textbox', { name: 'Pay now for PUR/2026-27/000002' }),
    ).toHaveValue('');
    expect(
      screen.getByRole('status', { name: 'Allocation status' }),
    ).toHaveTextContent('Allocated ₹1,200.00 of ₹1,200.00 ✓');
    expect(saveButton()).toBeEnabled();

    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Method' }),
      'UPI',
    );
    await user.keyboard('{F8}');
    await waitFor(() => expect(api.createPaymentOut).toHaveBeenCalledTimes(1));
    expect(created(api)).toMatchObject({
      supplierId: supplier.id,
      amountPaise: '120000',
      method: 'UPI',
      allocations: [
        {
          kind: 'OPENING',
          targetId: 'op1',
          amountPaise: '50000',
          expectedDuePaise: '50000',
        },
        {
          kind: 'PURCHASE',
          targetId: 'pb1',
          amountPaise: '70000',
          expectedDuePaise: '100000',
        },
      ],
    });
    expect(
      await screen.findByText(
        `Payment-Out saved: ₹1,200.00 to ${supplier.name}.`,
      ),
    ).toBeVisible();
    expect(changed).toHaveBeenCalled();
    // The bills are read again after the save.
    await waitFor(() =>
      expect(
        vi.mocked(api.supplierOpenBills).mock.calls.length,
      ).toBeGreaterThan(1),
    );
  });

  it('never saves while the allocations differ from the amount', async () => {
    const api = paymentOutApi();
    const { user } = renderPage(api);
    await chooseSupplier(user);
    await user.type(screen.getByRole('textbox', { name: 'Amount (₹)' }), '600');
    await user.type(
      screen.getByRole('textbox', { name: 'Pay now for Opening To pay' }),
      '500',
    );
    expect(saveButton()).toBeDisabled();
    expect(
      screen.getByRole('status', { name: 'Allocation status' }),
    ).toHaveTextContent('Allocated ₹500.00 of ₹600.00 · ₹100.00 left');
    await user.keyboard('{Control>}s{/Control}');
    expect(
      await screen.findByText(
        'Allocate exactly ₹600.00 before saving (allocated ₹500.00)',
      ),
    ).toBeVisible();
    expect(api.createPaymentOut).not.toHaveBeenCalled();
  });

  it('reuses the request key on a retry, shows Rust errors as they are and reads the bills again', async () => {
    const api = paymentOutApi({
      createPaymentOut: vi
        .fn()
        .mockRejectedValueOnce(new Error('Database is busy'))
        .mockRejectedValueOnce(
          new Error(
            'PUR/2026-27/000001 changed: To pay is now ₹600.00. Reload and allocate again.',
          ),
        )
        .mockImplementation(async (input: SupplierPaymentInput) =>
          savedPayment(input),
        ),
    });
    const { user } = renderPage(api);
    await chooseSupplier(user);
    await user.type(screen.getByRole('textbox', { name: 'Amount (₹)' }), '500');
    await user.click(
      screen.getByRole('button', { name: /Allocate oldest first/ }),
    );
    await user.click(saveButton());
    expect(await screen.findByText('Database is busy')).toBeVisible();
    await waitFor(() => expect(saveButton()).toBeEnabled());
    await user.click(saveButton());
    expect(
      await screen.findByText(
        'PUR/2026-27/000001 changed: To pay is now ₹600.00. Reload and allocate again.',
      ),
    ).toBeVisible();
    expect(created(api, 1).idempotencyKey).toBe(created(api, 0).idempotencyKey);
    // After an error the open bills are read again from Rust.
    expect(
      vi.mocked(api.supplierOpenBills).mock.calls.length,
    ).toBeGreaterThanOrEqual(3);

    // A changed payment gets a new key.
    const amount = screen.getByRole('textbox', { name: 'Amount (₹)' });
    await user.clear(amount);
    await user.type(amount, '400');
    await user.click(
      screen.getByRole('button', { name: /Allocate oldest first/ }),
    );
    await waitFor(() => expect(saveButton()).toBeEnabled());
    await user.click(saveButton());
    await waitFor(() => expect(api.createPaymentOut).toHaveBeenCalledTimes(3));
    expect(created(api, 2).idempotencyKey).not.toBe(
      created(api, 0).idempotencyKey,
    );
  });

  it('Quick Pay prefills the bill from a fresh read of its due', async () => {
    const api = paymentOutApi();
    renderPage(api, {
      initialSupplierId: supplier.id,
      initialPurchaseId: olderBill.id,
    });
    expect(
      await screen.findByText(
        `Quick Pay: ${olderBill.reference} · To pay ₹1,000.00`,
      ),
    ).toBeVisible();
    // The notice and the prefilled amount come from the same fresh read but
    // can paint a moment apart, so wait for the amount itself.
    await waitFor(() =>
      expect(screen.getByRole('textbox', { name: 'Amount (₹)' })).toHaveValue(
        '1000.00',
      ),
    );
    // Starts on Amount, so the supplier list does not cover the form.
    expect(screen.getByRole('textbox', { name: 'Amount (₹)' })).toHaveFocus();
    expect(
      screen.getByRole('textbox', {
        name: `Pay now for ${olderBill.reference}`,
      }),
    ).toHaveValue('1000.00');
    expect(
      screen.getByRole('textbox', { name: 'Pay now for Opening To pay' }),
    ).toHaveValue('');
    expect(api.supplierOpenBills).toHaveBeenCalledWith(supplier.id);
    expect(saveButton()).toBeEnabled();
  });

  it('Quick Pay says so when the bill has nothing to pay', async () => {
    const api = paymentOutApi();
    renderPage(api, {
      initialSupplierId: supplier.id,
      initialPurchaseId: 'paid-bill',
    });
    expect(
      await screen.findByText(
        'This purchase bill has nothing to pay. Review open bills.',
      ),
    ).toBeVisible();
    expect(screen.getByRole('textbox', { name: 'Amount (₹)' })).toHaveValue('');
  });

  it('lists Payment-Out, shows its detail and reverses only with a reason', async () => {
    const api = paymentOutApi();
    const { user, changed } = renderPage(api);
    const records = await screen.findByRole('region', {
      name: 'Payment-Out records',
    });
    expect(await within(records).findByText(supplier.name)).toBeVisible();
    expect(within(records).getByText('UPI-77')).toBeVisible();
    expect(api.listPaymentsOut).toHaveBeenCalledWith(
      expect.objectContaining({ supplierId: null, status: null, offset: 0 }),
    );

    await user.click(
      within(records).getByRole('button', { name: /^View Payment-Out/ }),
    );
    const detail = await screen.findByRole('dialog', {
      name: 'Payment-Out details',
    });
    expect(
      within(
        within(detail).getByRole('table', { name: 'Bills paid' }),
      ).getByText('PUR/2026-27/000001'),
    ).toBeVisible();
    await user.keyboard('{Escape}');

    await user.click(
      within(records).getByRole('button', { name: /^Reverse Payment-Out/ }),
    );
    const dialog = await screen.findByRole('dialog', {
      name: 'Reverse Payment-Out?',
    });
    const confirm = within(dialog).getByRole('button', {
      name: 'Reverse Payment-Out',
    });
    expect(confirm).toBeDisabled();
    // Alt+A and F8 belong to the form, never to an open dialog.
    await user.keyboard('{F8}');
    expect(api.createPaymentOut).not.toHaveBeenCalled();
    await user.type(
      within(dialog).getByRole('textbox', { name: 'Reason for reversal' }),
      'Paid twice by mistake',
    );
    await user.click(confirm);
    await waitFor(() => expect(api.reversePaymentOut).toHaveBeenCalledTimes(1));
    expect(vi.mocked(api.reversePaymentOut).mock.calls[0][0]).toMatchObject({
      paymentId: listedPayment.id,
      reason: 'Paid twice by mistake',
    });
    expect(
      await screen.findByText(
        'Payment-Out reversed and moved to the Recycle Bin. Its bills are due again.',
      ),
    ).toBeVisible();
    expect(changed).toHaveBeenCalled();
  });
});
