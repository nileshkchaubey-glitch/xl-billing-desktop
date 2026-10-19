import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import type { Payment } from '../../../../../packages/contracts';
import { makeApi, party } from '../invoice-entry/InvoiceEditor.fixtures';
import { Payments } from './Payments';

it('shows exact manual-entry totals without allocating or saving on its own', async () => {
  const user = userEvent.setup();
  const api = makeApi({
    financialReport: vi
      .fn()
      .mockResolvedValue({
        rows: [
          {
            id: 'i',
            kind: 'INVOICE',
            reference: 'SYN-EXACT',
            balancePaise: '9007199254740993',
          },
        ],
        totalRows: 1,
      }),
  });
  render(<Payments api={api} parties={[party]} onChanged={vi.fn()} />);
  await user.selectOptions(screen.getByLabelText('Party'), party.id);
  const allocation = await screen.findByLabelText('Allocate to SYN-EXACT');
  expect(allocation).toHaveValue('');
  const summary = within(
    screen.getByRole('complementary', { name: 'Receipt summary' }),
  );
  fireEvent.change(screen.getByLabelText('Receipt amount (₹)'), {
    target: { value: '90071992547409.93' },
  });
  fireEvent.change(allocation, { target: { value: '90071992547409.92' } });
  expect(summary.getByText('₹9,00,71,99,25,47,409.93')).toBeVisible();
  expect(summary.getByText('₹9,00,71,99,25,47,409.92')).toBeVisible();
  expect(summary.getByText('₹0.01')).toBeVisible();
  fireEvent.change(allocation, { target: { value: '90071992547409.94' } });
  expect(summary.getByText('Over-applied')).toBeVisible();
  fireEvent.change(allocation, { target: { value: 'invalid' } });
  expect(summary.getAllByText('—')).toHaveLength(3);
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
        { id: 'invoice-1', reference: 'SYN/001', balancePaise: '10000' },
        { id: 'invoice-2', reference: 'SYN/002', balancePaise: '20000' },
      ],
      totalRows: 2,
    }),
  });
  const onChanged = vi.fn().mockResolvedValue(undefined);
  render(<Payments api={api} parties={[party]} onChanged={onChanged} />);
  await user.selectOptions(screen.getByLabelText('Party'), party.id);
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
  expect(await screen.findByText('Imported')).toBeVisible();
  expect(screen.getByText('Cheque')).toBeInTheDocument();
  expect(screen.getByText('Original source note')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Reverse' })).toBeDisabled();
  expect(
    screen.getByText('Source history preserved; reversal restricted.'),
  ).toBeVisible();
  expect(reversePayment).not.toHaveBeenCalled();
});
