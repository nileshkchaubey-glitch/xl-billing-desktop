import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import type { Payment } from '../../../../../packages/contracts';
import { makeApi, party } from '../invoice-entry/InvoiceEditor.fixtures';
import { Payments } from './Payments';
import { render } from './Payments.fixtures';

const payment: Payment = {
  id: 'synthetic-independent',
  partyId: party.id,
  partyName: 'Synthetic दुकान',
  idempotencyKey: 'synthetic-payment-key',
  amountPaise: '10001',
  paymentDate: '2026-11-01',
  method: 'UPI',
  reference: 'SYN-REF',
  notes: '',
  allocations: [{ invoiceId: 'synthetic-sale', amountPaise: '5000' }],
  openingAllocations: [
    { openingReceivableId: 'synthetic-opening', amountPaise: '5001' },
  ],
  status: 'ACTIVE',
  reversalReason: null,
  reversedAt: null,
  createdAt: '2026-11-01',
};

it('confirms the full allocation impact, retains the failed key, locks duplicates and refreshes only on success', async () => {
  const user = userEvent.setup();
  let finish!: () => void;
  const movePaymentToBin = vi
    .fn()
    .mockRejectedValueOnce(new Error('Synthetic move failure'))
    .mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
  const listPayments = vi.fn().mockResolvedValue({
    rows: [payment],
    totalRows: 1,
    activeTotalPaise: '10001',
  });
  const api = makeApi({ listPayments, movePaymentToBin });
  const onChanged = vi.fn().mockResolvedValue(undefined);
  const onBusy = vi.fn();
  render(
    <Payments
      api={api}
      parties={[party]}
      onChanged={onChanged}
      onBusy={onBusy}
      initialPartyId={party.id}
    />,
  );
  await user.click(await screen.findByRole('button', { name: 'Delete' }));
  const dialog = screen.getByRole('dialog', { name: 'Delete transaction?' });
  expect(movePaymentToBin).not.toHaveBeenCalled();
  expect(dialog).toHaveAccessibleDescription(
    expect.stringContaining('Do you want to delete this transaction?'),
  );
  expect(dialog).toHaveAccessibleDescription(
    expect.stringContaining(
      'retained in Recycle Bin. Restore is not yet supported.',
    ),
  );
  expect(dialog).toHaveAccessibleDescription(
    expect.stringContaining(
      'All allocations to linked invoices and openings will be reversed',
    ),
  );
  expect(dialog).toHaveAccessibleDescription(
    expect.stringContaining(
      'Party outstanding, ledgers and reports will be recalculated',
    ),
  );
  expect(dialog).toHaveAccessibleDescription(
    expect.stringContaining('₹100.01'),
  );
  const confirm = within(dialog).getByRole('button', {
    name: 'Delete',
  });
  expect(confirm).toBeDisabled();
  const reason = within(dialog).getByRole('textbox');
  expect(reason).toBeRequired();
  expect(reason).toHaveAttribute('maxLength', '1000');
  fireEvent.change(reason, { target: { value: '  ' } });
  expect(confirm).toBeDisabled();
  fireEvent.submit(reason.closest('form')!);
  expect(movePaymentToBin).not.toHaveBeenCalled();
  fireEvent.change(reason, { target: { value: 'x'.repeat(1001) } });
  expect(confirm).toBeDisabled();
  fireEvent.change(reason, {
    target: { value: 'Synthetic duplicate receipt' },
  });
  await user.click(confirm);
  expect(await within(dialog).findByRole('alert')).toHaveTextContent(
    'Synthetic move failure',
  );
  expect(onChanged).not.toHaveBeenCalled();
  expect(listPayments).toHaveBeenCalledTimes(1);
  await user.dblClick(confirm);
  expect(movePaymentToBin).toHaveBeenCalledTimes(2);
  expect(movePaymentToBin.mock.calls[0][0]).toEqual(
    movePaymentToBin.mock.calls[1][0],
  );
  expect(movePaymentToBin.mock.calls[0][0]).toMatchObject({
    paymentId: payment.id,
    reason: 'Synthetic duplicate receipt',
    idempotencyKey: expect.any(String),
  });
  expect(onBusy).toHaveBeenLastCalledWith(true);
  expect(
    within(dialog).getByRole('button', { name: 'Deleting…' }),
  ).toBeDisabled();
  await user.keyboard('{Escape}');
  expect(screen.getByRole('dialog')).toBeVisible();
  await act(async () => finish());
  await waitFor(() => expect(onChanged).toHaveBeenCalledOnce());
  expect(listPayments).toHaveBeenCalledTimes(2);
  expect(api.financialReport).toHaveBeenCalledTimes(2);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(api.reversePayment).not.toHaveBeenCalled();
  expect(
    screen.getByText(
      'Receipt deleted. It is in the Recycle Bin. The bills are due again.',
    ),
  ).toBeVisible();
});

it.each([
  { imported: true, title: 'Imported receipts' },
  { idempotencyKey: 'legacy:source', title: 'Legacy source receipts' },
  { idempotencyKey: 'invoice:initial', title: 'Initial invoice receipts' },
  { status: 'REVERSED' as const, title: 'Only active independent receipts' },
])(
  'protects $title without changing Print / PDF',
  async ({ title, ...overrides }) => {
    const api = makeApi({
      listPayments: vi.fn().mockResolvedValue({
        rows: [{ ...payment, ...overrides }],
        totalRows: 1,
        activeTotalPaise: '0',
      }),
    });
    render(<Payments api={api} parties={[party]} onChanged={vi.fn()} />);
    const move = await screen.findByRole('button', {
      name: 'Delete',
    });
    expect(move).toBeDisabled();
    expect(move).toHaveAttribute('title', expect.stringContaining(title));
    expect(screen.getByRole('button', { name: 'Print / PDF…' })).toBeEnabled();
    expect(api.movePaymentToBin).not.toHaveBeenCalled();
  },
);

it('keeps Reverse separate and reports a post-move refresh failure without resubmitting', async () => {
  const user = userEvent.setup();
  const api = makeApi({
    listPayments: vi.fn().mockResolvedValue({
      rows: [payment],
      totalRows: 1,
      activeTotalPaise: '10001',
    }),
    movePaymentToBin: vi.fn().mockResolvedValue({}),
  });
  render(
    <Payments
      api={api}
      parties={[party]}
      onChanged={vi
        .fn()
        .mockRejectedValue(new Error('Synthetic bootstrap failure'))}
    />,
  );
  await user.click(await screen.findByRole('button', { name: 'Reverse' }));
  expect(
    screen.getByRole('dialog', { name: 'Reverse receipt?' }),
  ).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Keep receipt' }));
  await user.click(screen.getByRole('button', { name: 'Delete' }));
  await user.type(screen.getByRole('textbox'), 'Synthetic correction');
  await user.click(screen.getByRole('button', { name: 'Delete' }));
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
  );
  expect(screen.getByRole('alert')).toHaveTextContent(
    'Synthetic bootstrap failure',
  );
  expect(screen.getByRole('alert')).toHaveTextContent(
    'Receipt deleted. It is in the Recycle Bin. The bills are due again; list refresh failed',
  );
  expect(api.movePaymentToBin).toHaveBeenCalledOnce();
  expect(api.reversePayment).not.toHaveBeenCalled();
});

it('returns keyboard focus on dismissal and gives a changed reason a new Move request key', async () => {
  const user = userEvent.setup();
  const api = makeApi({
    listPayments: vi.fn().mockResolvedValue({
      rows: [payment],
      totalRows: 1,
      activeTotalPaise: '10001',
    }),
    movePaymentToBin: vi
      .fn()
      .mockRejectedValue(new Error('Synthetic rejection')),
  });
  render(<Payments api={api} parties={[party]} onChanged={vi.fn()} />);
  const opener = await screen.findByRole('button', {
    name: 'Delete',
  });
  await user.click(opener);
  const dialog = screen.getByRole('dialog', { name: 'Delete transaction?' });
  const reason = within(dialog).getByRole('textbox');
  // Ready to type the reason; the red button never has the focus first.
  await waitFor(() => expect(reason).toHaveFocus());
  expect(api.movePaymentToBin).not.toHaveBeenCalled();
  await user.type(reason, 'Synthetic cancelled Delete');
  await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  await waitFor(() => expect(opener).toHaveFocus());
  expect(api.movePaymentToBin).not.toHaveBeenCalled();
  expect(api.reversePayment).not.toHaveBeenCalled();
  await user.click(opener);
  await user.keyboard('{Escape}');
  await waitFor(() => expect(opener).toHaveFocus());
  await user.click(opener);
  await user.type(screen.getByRole('textbox'), 'Synthetic first reason');
  await user.click(screen.getByRole('button', { name: 'Delete' }));
  await screen.findByRole('alert');
  fireEvent.change(screen.getByRole('textbox'), {
    target: { value: 'Synthetic changed reason' },
  });
  await user.click(screen.getByRole('button', { name: 'Delete' }));
  await waitFor(() => expect(api.movePaymentToBin).toHaveBeenCalledTimes(2));
  const calls = vi.mocked(api.movePaymentToBin).mock.calls;
  expect(calls[0][0].idempotencyKey).not.toBe(calls[1][0].idempotencyKey);
  expect(api.reversePayment).not.toHaveBeenCalled();
});

it('names a receipt without a Reference by its date, not by its id (#232)', async () => {
  const user = userEvent.setup();
  const api = makeApi({
    listPayments: vi.fn().mockResolvedValue({
      rows: [{ ...payment, reference: '' }],
      totalRows: 1,
      activeTotalPaise: '10001',
    }),
  });
  render(<Payments api={api} parties={[party]} onChanged={vi.fn()} />);
  await user.click(await screen.findByRole('button', { name: 'Delete' }));
  const dialog = screen.getByRole('dialog', { name: 'Delete transaction?' });
  expect(dialog).toHaveAccessibleDescription(
    expect.stringContaining(
      'Payment-In of 01/11/2026 for Synthetic दुकान, ₹100.01, will be reversed.',
    ),
  );
  expect(dialog).not.toHaveTextContent(payment.id);
});
