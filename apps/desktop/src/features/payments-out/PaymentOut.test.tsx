import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type {
  BillingApi,
  SupplierPaymentInput,
} from '../../../../../packages/contracts';
import { PageMemoryProvider } from '../../components/pageMemory';
import { ToastProvider } from '../../components/SaveMessages';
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
      <ToastProvider>
        <PaymentOutPage
          api={api}
          parties={[supplier, bothParty, customer]}
          onChanged={changed}
          onBusy={vi.fn()}
          {...props}
        />
      </ToastProvider>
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
  screen.getByRole('button', { name: 'Save Payment-Out' });
const total = () => screen.getByRole('status', { name: 'Payment total' });
const list = () => screen.findByRole('region', { name: 'Payment-Out records' });
const created = (api: BillingApi, call = 0) =>
  vi.mocked(api.createPaymentOut).mock.calls[call][0] as SupplierPaymentInput;

describe('Payment-Out', () => {
  it('shows the PAYMENT-OUT page and finds only Supplier and Both parties', async () => {
    const api = paymentOutApi();
    const { user } = renderPage(api);
    expect(
      screen.getByRole('heading', { name: 'Payment-Out', level: 1 }),
    ).toBeVisible();
    expect(
      screen.getByText('Payment-Out', { selector: '.list-chip' }),
    ).toBeVisible();
    const lookup = screen.getByRole('combobox', { name: 'Supplier' });
    // The list does not cover the form until the user asks for it.
    expect(lookup).toHaveFocus();
    expect(lookup).toHaveAttribute('aria-expanded', 'false');
    await user.click(lookup);
    const names = within(screen.getByRole('listbox'))
      .getAllByRole('option')
      .map((option) => option.textContent ?? '');
    expect(names.some((name) => name.includes(supplier.name))).toBe(true);
    expect(names.some((name) => name.includes(bothParty.name))).toBe(true);
    expect(names.some((name) => name.includes(customer.name))).toBe(false);
  });

  it('lists unpaid bills oldest first, fills only on Alt+A and saves with each due', async () => {
    const api = paymentOutApi();
    const { user, changed } = renderPage(api);
    await chooseSupplier(user);
    expect(
      screen.getByRole('combobox', { name: 'Supplier' }),
    ).toHaveAccessibleDescription(/To pay ₹2,300.00/);
    expect(screen.getByRole('textbox', { name: 'Amount (₹)' })).toHaveFocus();
    const rows = within(
      screen.getByRole('region', { name: 'Unpaid bills, oldest first' }),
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
    // Never automatic: nothing is filled until Alt+A.
    expect(
      screen.getByRole('textbox', {
        name: `Pay now for ${olderBill.reference}`,
      }),
    ).toHaveValue('');
    expect(total()).toHaveTextContent('₹1,200.00 left to match');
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
    expect(total()).toHaveTextContent('₹1,200.00 matched ✓');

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
        `Payment-Out saved · ₹1,200.00 · ${supplier.name}`,
      ),
    ).toBeVisible();
    expect(changed).toHaveBeenCalled();
    // The form is empty, the supplier stays, and one more key saves nothing.
    expect(total()).toHaveTextContent(
      `Last saved: ₹1,200.00 · ${supplier.name}`,
    );
    const lookup = screen.getByRole('combobox', { name: 'Supplier' });
    await waitFor(() => expect(lookup).toHaveFocus());
    expect(lookup).toHaveValue(supplier.name);
    expect(screen.getByRole('textbox', { name: 'Amount (₹)' })).toHaveValue('');
    await user.keyboard('{F8}');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(api.createPaymentOut).toHaveBeenCalledTimes(1);
    // The bills are read again after the save.
    await waitFor(() =>
      expect(
        vi.mocked(api.supplierOpenBills).mock.calls.length,
      ).toBeGreaterThan(1),
    );
  });

  it('never saves while the bills differ from the amount, and shows each mistake at its field', async () => {
    const api = paymentOutApi();
    const { user } = renderPage(api);
    await user.keyboard('{F8}');
    const lookup = screen.getByRole('combobox', { name: 'Supplier' });
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Not saved. Check the fields in red.',
    );
    expect(lookup).toHaveFocus();
    expect(lookup).toHaveAccessibleDescription(/Choose a supplier\./);
    await chooseSupplier(user);
    await user.type(screen.getByRole('textbox', { name: 'Amount (₹)' }), '600');
    const opening = screen.getByRole('textbox', {
      name: 'Pay now for Opening To pay',
    });
    await user.type(opening, '500');
    expect(total()).toHaveTextContent('₹100.00 left to match');
    await user.keyboard('{Control>}s{/Control}');
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Match the full amount to bills: ₹100.00 left to match.',
    );
    expect(opening).toHaveFocus();
    await user.clear(opening);
    await user.type(opening, '600{F8}');
    expect(opening).toHaveAccessibleDescription('Only ₹500.00 is due.');
    // Enter only moves on.
    await user.keyboard('{Enter}');
    expect(
      screen.getByRole('textbox', {
        name: `Pay now for ${olderBill.reference}`,
      }),
    ).toHaveFocus();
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
    await user.click(screen.getByRole('button', { name: 'Fill oldest first' }));
    await user.click(saveButton());
    expect(
      await screen.findByText('Not saved. Database is busy'),
    ).toBeVisible();
    await waitFor(() => expect(saveButton()).toBeEnabled());
    await user.click(saveButton());
    expect(
      await screen.findByText(
        'Not saved. PUR/2026-27/000001 changed: To pay is now ₹600.00. Reload and allocate again.',
      ),
    ).toBeVisible();
    // Nothing typed is lost.
    expect(screen.getByRole('textbox', { name: 'Amount (₹)' })).toHaveValue(
      '500',
    );
    expect(created(api, 1).idempotencyKey).toBe(created(api, 0).idempotencyKey);
    // After an error the open bills are read again from Rust.
    expect(
      vi.mocked(api.supplierOpenBills).mock.calls.length,
    ).toBeGreaterThanOrEqual(3);

    // A changed payment gets a new key.
    const amount = screen.getByRole('textbox', { name: 'Amount (₹)' });
    await user.clear(amount);
    await user.type(amount, '400');
    await user.click(screen.getByRole('button', { name: 'Fill oldest first' }));
    await waitFor(() => expect(saveButton()).toBeEnabled());
    await user.click(saveButton());
    await waitFor(() => expect(api.createPaymentOut).toHaveBeenCalledTimes(3));
    expect(created(api, 2).idempotencyKey).not.toBe(
      created(api, 0).idempotencyKey,
    );
  });

  it('says that a payment is saved even when the lists cannot be read again', async () => {
    const api = paymentOutApi();
    const { user, changed } = renderPage(api);
    changed.mockRejectedValue(new Error('Synthetic refresh failure'));
    await chooseSupplier(user);
    await user.keyboard('500{Alt>}a{/Alt}{F8}');
    expect(
      await screen.findByText(
        'Payment-Out saved; list refresh failed: Synthetic refresh failure',
      ),
    ).toBeVisible();
    expect(screen.queryByText(/Not saved/)).not.toBeInTheDocument();
  });

  it('offers Try again when the unpaid bills could not be loaded', async () => {
    const api = paymentOutApi();
    vi.mocked(api.supplierOpenBills).mockRejectedValueOnce(
      new Error('Synthetic load failure'),
    );
    const { user } = renderPage(api, { initialSupplierId: supplier.id });
    expect(
      await screen.findByText('Unpaid bills could not be loaded.'),
    ).toBeVisible();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Synthetic load failure',
    );
    await user.type(screen.getByRole('textbox', { name: 'Amount (₹)' }), '70');
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(
      await screen.findByLabelText(`Pay now for ${olderBill.reference}`),
    ).toBeVisible();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Amount (₹)' })).toHaveValue(
      '70',
    );
  });

  it('shows no old due or "Last saved" after a failed read or a reversal', async () => {
    const api = paymentOutApi();
    const { user } = renderPage(api);
    await chooseSupplier(user);
    await user.keyboard('500{Alt>}a{/Alt}');
    vi.mocked(api.supplierOpenBills).mockRejectedValueOnce(
      new Error('Synthetic load failure'),
    );
    await user.keyboard('{F8}');
    expect(
      await screen.findByText('Unpaid bills could not be loaded.'),
    ).toBeVisible();
    expect(total()).toHaveTextContent('Last saved: ₹500.00');
    expect(screen.queryByLabelText(/^Pay now for/)).not.toBeInTheDocument();
    expect(
      screen.getByRole('combobox', { name: 'Supplier' }),
    ).toHaveAccessibleDescription(/To pay could not be loaded/);
    await user.click(
      await within(await list()).findByRole('button', {
        name: /^Reverse Payment-Out/,
      }),
    );
    await user.type(
      await screen.findByRole('textbox', { name: 'Reason for reversal' }),
      'Synthetic mistake',
    );
    await user.click(
      screen.getByRole('button', { name: 'Reverse Payment-Out' }),
    );
    expect(
      await screen.findByLabelText('Pay now for Opening To pay'),
    ).toBeVisible();
    expect(total()).not.toHaveTextContent('Last saved');
  });

  it('starts the list on its first page for another supplier', async () => {
    const rows = Array.from({ length: 30 }, (_, index) => ({
      ...listedPayment,
      id: `pay-${index}`,
    }));
    const { user } = renderPage(
      paymentOutApi({
        listPaymentsOut: vi.fn().mockResolvedValue({
          rows,
          totalRows: 30,
          activeTotalPaise: '900000',
        }),
      }),
    );
    await user.click(await screen.findByRole('button', { name: 'Next' }));
    expect(screen.getByText('Page 2 of 2')).toBeVisible();
    await chooseSupplier(user);
    expect(await screen.findByText('Page 1 of 2')).toBeVisible();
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
    expect(total()).toHaveTextContent('₹1,000.00 matched ✓');
  });

  it('Quick Pay says so when the bill has nothing to pay', async () => {
    const api = paymentOutApi();
    renderPage(api, {
      initialSupplierId: supplier.id,
      initialPurchaseId: 'paid-bill',
    });
    expect(
      await screen.findByText(
        'This purchase bill has nothing to pay. Choose another bill.',
      ),
    ).toBeVisible();
    expect(screen.getByRole('textbox', { name: 'Amount (₹)' })).toHaveValue('');
  });

  it('lists Payment-Out, shows its detail and reverses only with a reason', async () => {
    const api = paymentOutApi();
    const { user, changed } = renderPage(api);
    const records = await list();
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
    const viewButton = within(records).getByRole('button', {
      name: /^View Payment-Out/,
    });
    await waitFor(() => expect(viewButton).toHaveFocus());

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
    expect(within(dialog).getByRole('textbox')).toHaveFocus();
    // The Recycle Bin page does not list it, so nothing here may say so (#222).
    expect(dialog).toHaveAccessibleDescription(
      /The payment stays in the list as Reversed\.$/,
    );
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
      await screen.findByText('Payment-Out reversed. The bills are due again.'),
    ).toBeVisible();
    expect(changed).toHaveBeenCalled();
    await waitFor(() => expect(viewButton).toHaveFocus());
  });

  it('opens Reverse from the details and keeps typed amounts of the form', async () => {
    const { user } = renderPage(paymentOutApi());
    await chooseSupplier(user);
    await user.keyboard('500{Alt>}a{/Alt}');
    const records = await list();
    await user.click(
      await within(records).findByRole('button', { name: /^View Payment-Out/ }),
    );
    await user.click(await screen.findByRole('button', { name: 'Reverse…' }));
    const reason = await screen.findByRole('textbox', {
      name: 'Reason for reversal',
    });
    await waitFor(() => expect(reason).toHaveFocus());
    await user.type(reason, 'Synthetic mistake');
    await user.click(
      screen.getByRole('button', { name: 'Reverse Payment-Out' }),
    );
    expect(await screen.findByText(/^Payment-Out reversed\./)).toBeVisible();
    // Their due did not change, so nothing typed is lost.
    expect(screen.getByLabelText('Pay now for Opening To pay')).toHaveValue(
      '500.00',
    );
    expect(total()).toHaveTextContent('₹500.00 matched ✓');
  });
});

it('warns about a future payment date and still saves', async () => {
  const api = paymentOutApi();
  const { user } = renderPage(api);
  await chooseSupplier(user);
  const date = screen.getByRole('textbox', { name: 'Payment date' });
  expect(date).not.toHaveAccessibleDescription();
  await user.clear(date);
  await user.type(date, '01/01/2099');
  expect(date).toHaveAccessibleDescription(
    'This date is in the future. Check it.',
  );
  await user.type(
    screen.getByRole('textbox', { name: `Pay now for ${olderBill.reference}` }),
    '1',
  );
  await user.type(screen.getByRole('textbox', { name: 'Amount (₹)' }), '1');
  await user.click(saveButton());
  await waitFor(() => expect(api.createPaymentOut).toHaveBeenCalledOnce());
  expect(created(api).paymentDate).toBe('2099-01-01');
});
