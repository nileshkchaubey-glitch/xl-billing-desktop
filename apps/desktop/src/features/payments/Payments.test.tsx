import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import type { Payment } from '../../../../../packages/contracts';
import { makeApi, party } from '../invoice-entry/InvoiceEditor.fixtures';
import { Payments } from './Payments';
import { chooseParty, render } from './Payments.fixtures';

it('shows exact manual-entry totals without allocating or saving on its own', async () => {
  const user = userEvent.setup();
  const api = makeApi({
    financialReport: vi.fn().mockResolvedValue({
      rows: [
        {
          id: 'i',
          kind: 'INVOICE',
          reference: 'SYN-EXACT',
          balancePaise: '9007199254740993',
          date: '2026-10-17',
        },
      ],
      totalRows: 1,
    }),
  });
  render(<Payments api={api} parties={[party]} onChanged={vi.fn()} />);
  await chooseParty(user, party.name);
  const allocation = await screen.findByLabelText('Allocate to SYN-EXACT');
  expect(allocation).toHaveValue('');
  const total = screen.getByRole('status', { name: 'Receipt total' });
  fireEvent.change(screen.getByLabelText('Receipt amount (₹)'), {
    target: { value: '90071992547409.93' },
  });
  fireEvent.change(allocation, { target: { value: '90071992547409.92' } });
  expect(total).toHaveTextContent('₹0.01 left to match');
  fireEvent.change(allocation, { target: { value: '90071992547409.94' } });
  expect(total).toHaveTextContent('₹0.01 too much');
  fireEvent.change(allocation, { target: { value: '90071992547409.93' } });
  expect(total).toHaveTextContent('₹9,00,71,99,25,47,409.93 matched ✓');
  fireEvent.change(allocation, { target: { value: 'invalid' } });
  expect(total).toHaveTextContent('Check the amounts');
  expect(api.createPayment).not.toHaveBeenCalled();
});

it('retains allocations and the request key after failure, and refreshes after retry', async () => {
  const user = userEvent.setup();
  const createPayment = vi
    .fn()
    .mockRejectedValueOnce(new Error('Synthetic receipt failure'))
    .mockImplementationOnce(
      async (input) =>
        ({
          ...input,
          id: 'receipt-1',
          partyName: party.name,
          status: 'ACTIVE',
          reversedAt: null,
          reversalReason: null,
          createdAt: '2026-10-16',
        }) satisfies Payment,
    );
  const api = makeApi({
    createPayment,
    financialReport: vi.fn().mockResolvedValue({
      rows: [
        {
          id: 'invoice-1',
          reference: 'SYN/001',
          date: '2026-10-01',
          balancePaise: '10000',
        },
        {
          id: 'invoice-2',
          reference: 'SYN/002',
          date: '2026-10-02',
          balancePaise: '20000',
        },
      ],
      totalRows: 2,
    }),
  });
  const onChanged = vi.fn().mockResolvedValue(undefined);
  render(<Payments api={api} parties={[party]} onChanged={onChanged} />);
  await chooseParty(user, party.name);
  await screen.findByLabelText('Allocate to SYN/001');
  fireEvent.change(screen.getByLabelText('Receipt amount (₹)'), {
    target: { value: '150.00' },
  });
  fireEvent.change(screen.getByLabelText('Allocate to SYN/001'), {
    target: { value: '50.00' },
  });
  fireEvent.change(screen.getByLabelText('Allocate to SYN/002'), {
    target: { value: '100.00' },
  });
  await user.click(screen.getByRole('button', { name: 'Save receipt' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Synthetic receipt failure',
  );
  expect(screen.getByLabelText('Allocate to SYN/001')).toHaveValue('50.00');
  await user.click(screen.getByRole('button', { name: 'Save receipt' }));
  await waitFor(() => expect(onChanged).toHaveBeenCalledOnce());
  expect(createPayment).toHaveBeenCalledTimes(2);
  expect(createPayment.mock.calls[0][0]).toEqual(
    createPayment.mock.calls[1][0],
  );
  expect(createPayment.mock.calls[1][0]).toMatchObject({
    amountPaise: '15000',
    allocations: [
      { invoiceId: 'invoice-1', amountPaise: '5000' },
      { invoiceId: 'invoice-2', amountPaise: '10000' },
    ],
  });
  expect(screen.getByLabelText('Receipt amount (₹)')).toHaveValue('');
});

it('requires an audited reversal reason and keeps the dialog available after failure', async () => {
  const user = userEvent.setup();
  const payment: Payment = {
    id: 'payment-1',
    partyId: party.id,
    partyName: party.name,
    idempotencyKey: 'payment-key',
    amountPaise: '100',
    paymentDate: '2026-10-16',
    method: 'Cash',
    reference: '',
    notes: '',
    allocations: [{ invoiceId: 'invoice-1', amountPaise: '100' }],
    status: 'ACTIVE',
    reversalReason: null,
    reversedAt: null,
    createdAt: '2026-10-16',
  };
  const reversePayment = vi
    .fn()
    .mockRejectedValueOnce(new Error('Synthetic reversal failure'))
    .mockResolvedValueOnce({ ...payment, status: 'REVERSED' });
  const api = makeApi({
    listPayments: vi.fn().mockResolvedValue({
      rows: [payment],
      totalRows: 1,
      activeTotalPaise: '100',
    }),
    reversePayment,
  });
  render(
    <Payments
      api={api}
      parties={[party]}
      onChanged={vi.fn().mockResolvedValue(undefined)}
    />,
  );
  await user.click(await screen.findByRole('button', { name: 'Reverse' }));
  const dialog = screen.getByRole('dialog');
  expect(dialog).toHaveAccessibleDescription(
    `Reverse receipt of 16/10/2026 for ${party.name} (₹1.00)? The amounts paid on linked invoices and opening balances will be due again. The original receipt stays in history.`,
  );
  expect(
    within(dialog).getByRole('button', { name: 'Reverse receipt' }),
  ).toBeDisabled();
  await user.type(
    within(dialog).getByLabelText('Reason for reversal'),
    'Synthetic duplicate receipt',
  );
  await user.click(
    within(dialog).getByRole('button', { name: 'Reverse receipt' }),
  );
  await waitFor(() => expect(reversePayment).toHaveBeenCalledOnce());
  expect(screen.getByRole('dialog')).toBeInTheDocument();
  await user.click(
    within(dialog).getByRole('button', { name: 'Reverse receipt' }),
  );
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
  );
  expect(reversePayment.mock.calls[0][0]).toEqual(
    reversePayment.mock.calls[1][0],
  );
});

it('shows imported receipts with source mode and notes, and prevents rewriting their history', async () => {
  const user = userEvent.setup();
  const payment: Payment = {
    id: 'legacy-payment',
    partyId: party.id,
    partyName: party.name,
    idempotencyKey: 'legacy:receipt',
    amountPaise: '5000',
    paymentDate: '2024-02-10',
    method: 'Other',
    sourceMode: 'Cheque',
    reference: 'CH-1',
    notes: 'Original source note',
    allocations: [{ invoiceId: 'legacy-invoice', amountPaise: '5000' }],
    status: 'ACTIVE',
    reversalReason: null,
    reversedAt: null,
    createdAt: '2026-10-18',
    imported: true,
  };
  const reversePayment = vi.fn();
  render(
    <Payments
      api={makeApi({
        reversePayment,
        listPayments: vi.fn().mockResolvedValue({
          rows: [payment],
          totalRows: 1,
          activeTotalPaise: '5000',
        }),
      })}
      parties={[party]}
      onChanged={vi.fn().mockResolvedValue(undefined)}
    />,
  );
  const history = screen.getByRole('region', {
    name: 'Receipt history records',
  });
  expect(await within(history).findByText('Imported')).toBeVisible();
  expect(
    within(history).getByRole('columnheader', { name: 'Receipt date' }),
  ).toHaveAttribute('scope', 'col');
  screen.getByRole('button', { name: 'Print' }).focus();
  await user.tab();
  expect(history).toHaveFocus();
  await user.tab();
  // #53: the register headings are sort buttons, reached before the rows.
  expect(
    within(history).getByRole('button', { name: 'Sort by Receipt date' }),
  ).toHaveFocus();
  expect(screen.getByText('Cheque')).toBeInTheDocument();
  expect(screen.getByText('Original source note')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Reverse' })).toBeDisabled();
  expect(
    screen.getByText('Source history preserved; reversal restricted.'),
  ).toBeVisible();
  expect(reversePayment).not.toHaveBeenCalled();
});

it('prefills only the selected outstanding invoice from fresh receivables without auto-saving', async () => {
  const user = userEvent.setup();
  const api = makeApi({
    createPayment: vi
      .fn()
      .mockResolvedValue({ id: 'quick-receipt', amountPaise: '2500' }),
    financialReport: vi.fn().mockResolvedValue({
      rows: [
        {
          id: 'selected-invoice',
          kind: 'INVOICE',
          reference: 'SYN/007',
          balancePaise: '5005',
          date: '2026-10-17',
        },
        {
          id: 'other-invoice',
          kind: 'INVOICE',
          reference: 'SYN/008',
          balancePaise: '9000',
          date: '2026-10-17',
        },
        {
          id: 'opening',
          kind: 'OPENING',
          reference: 'Opening balance',
          balancePaise: '3000',
          date: '2026-10-17',
        },
      ],
      totalRows: 3,
    }),
  });
  render(
    <Payments
      api={api}
      parties={[party]}
      initialPartyId={party.id}
      initialInvoiceId="selected-invoice"
      onChanged={vi.fn().mockResolvedValue(undefined)}
    />,
  );
  await waitFor(() =>
    expect(screen.getByLabelText('Receipt amount (₹)')).toHaveValue('50.05'),
  );
  expect(screen.getByLabelText('Allocate to SYN/007')).toHaveValue('50.05');
  expect(screen.getByLabelText('Allocate to SYN/008')).toHaveValue('');
  expect(screen.getByLabelText('Allocate to Opening balance')).toHaveValue('');
  expect(screen.getByText(/Quick Pay: SYN\/007/)).toBeVisible();
  expect(api.createPayment).not.toHaveBeenCalled();
  await user.clear(screen.getByLabelText('Receipt amount (₹)'));
  await user.type(screen.getByLabelText('Receipt amount (₹)'), '25.00');
  await user.clear(screen.getByLabelText('Allocate to SYN/007'));
  await user.type(screen.getByLabelText('Allocate to SYN/007'), '25.00');
  expect(api.createPayment).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Save receipt' }));
  await waitFor(() => expect(api.createPayment).toHaveBeenCalledOnce());
  expect(api.createPayment).toHaveBeenCalledWith(
    expect.objectContaining({
      partyId: party.id,
      amountPaise: '2500',
      allocations: [{ invoiceId: 'selected-invoice', amountPaise: '2500' }],
      openingAllocations: [],
    }),
  );
});

it('does not invent an allocation when the selected invoice is no longer outstanding', async () => {
  const api = makeApi({
    financialReport: vi.fn().mockResolvedValue({
      rows: [
        {
          id: 'other-invoice',
          kind: 'INVOICE',
          reference: 'OTHER',
          balancePaise: '12300',
          date: '2026-10-17',
        },
      ],
      totalRows: 1,
    }),
  });
  render(
    <Payments
      api={api}
      parties={[party]}
      initialPartyId={party.id}
      initialInvoiceId="settled-invoice"
      onChanged={vi.fn().mockResolvedValue(undefined)}
    />,
  );
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'This bill is already paid.',
  );
  expect(screen.getByLabelText('Receipt amount (₹)')).toHaveValue('');
  expect(screen.getByLabelText('Allocate to OTHER')).toHaveValue('');
  expect(api.createPayment).not.toHaveBeenCalled();
});

it('lists what is due now whatever the dates, and only warns about a future date', async () => {
  const user = userEvent.setup();
  const createPayment = vi.fn().mockResolvedValue({
    amountPaise: '10000',
    partyName: party.name,
  });
  const api = makeApi({
    createPayment,
    financialReport: vi.fn().mockResolvedValue({
      rows: [
        {
          id: 'i',
          kind: 'INVOICE',
          reference: 'SYN/1',
          balancePaise: '10000',
          date: '2026-10-01',
        },
      ],
      totalRows: 1,
    }),
  });
  render(<Payments api={api} parties={[party]} onChanged={vi.fn()} />);
  await chooseParty(user, party.name);
  const allocation = await screen.findByLabelText('Allocate to SYN/1');
  expect(api.financialReport).toHaveBeenCalledWith(
    expect.objectContaining({ kind: 'RECEIVABLES', asOfDate: '9998-12-31' }),
  );
  const date = screen.getByRole('textbox', { name: 'Payment date' });
  expect(date).not.toHaveAccessibleDescription();
  fireEvent.change(date, { target: { value: '01/01/2099' } });
  expect(date).toHaveAccessibleDescription(
    'This date is in the future. Check it.',
  );
  fireEvent.change(screen.getByLabelText('Receipt amount (₹)'), {
    target: { value: '100' },
  });
  fireEvent.change(allocation, { target: { value: '100' } });
  await user.keyboard('{F8}');
  await waitFor(() =>
    expect(createPayment).toHaveBeenCalledWith(
      expect.objectContaining({ paymentDate: '2099-01-01' }),
    ),
  );
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('removes the "before this bill" message once that bill is no longer paid', async () => {
  const user = userEvent.setup();
  const api = makeApi({
    financialReport: vi.fn().mockResolvedValue({
      rows: [
        {
          id: 'i',
          kind: 'INVOICE',
          reference: 'SYN/1',
          balancePaise: '10000',
          date: '2099-01-01',
        },
      ],
      totalRows: 1,
    }),
  });
  render(<Payments api={api} parties={[party]} onChanged={vi.fn()} />);
  await chooseParty(user, party.name);
  const allocation = await screen.findByLabelText('Allocate to SYN/1');
  fireEvent.change(screen.getByLabelText('Receipt amount (₹)'), {
    target: { value: '100' },
  });
  fireEvent.change(allocation, { target: { value: '100' } });
  await user.keyboard('{F8}');
  const date = screen.getByRole('textbox', { name: 'Payment date' });
  expect(date).toHaveAccessibleDescription(
    'This is before SYN/1 (01/01/2099).',
  );
  expect(date).toHaveFocus();
  expect(api.createPayment).not.toHaveBeenCalled();
  fireEvent.change(allocation, { target: { value: '' } });
  expect(date).not.toHaveAttribute('aria-invalid');
  expect(date).not.toHaveAccessibleDescription();
});
