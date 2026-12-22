import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import type { Invoice } from '../../../../../packages/contracts';
import { item, makeApi, record } from '../invoice-entry/InvoiceEditor.fixtures';
import { ToastProvider } from '../../components/SaveMessages';
import { InvoiceDetail } from './InvoiceDetail';

function props(invoice: Invoice = record) {
  return {
    api: makeApi(),
    invoice,
    items: [item],
    onChanged: vi.fn(),
    autoPrint: false,
    onNew: vi.fn(),
    onSales: vi.fn(),
    onPrintDone: vi.fn(),
  };
}

it('confirms the exact unpaid Sale effect and revision, locks double submits, and retries the same request', async () => {
  const user = userEvent.setup();
  const p = props();
  let finish!: () => void;
  p.api.moveInvoiceToBin = vi
    .fn()
    .mockRejectedValueOnce(new Error('Synthetic stale sale'))
    .mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
  const after = { ...record, status: 'CANCELLED', revision: 2 };
  p.api.getInvoice = vi.fn().mockResolvedValue(after);
  render(<InvoiceDetail {...p} />, { wrapper: ToastProvider });
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(p.api.moveInvoiceToBin).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Delete' }));
  const dialog = screen.getByRole('dialog', { name: 'Delete transaction?' });
  expect(p.api.moveInvoiceToBin).not.toHaveBeenCalled();
  expect(dialog).toHaveAccessibleDescription(
    expect.stringContaining('Do you want to delete this transaction?'),
  );
  expect(dialog).toHaveAccessibleDescription(
    expect.stringContaining('kept in the Recycle Bin'),
  );
  expect(dialog).toHaveAccessibleDescription(
    expect.stringContaining(`The bill ${record.invoiceNumber}`),
  );
  expect(dialog).toHaveAccessibleDescription(
    expect.stringContaining('Paid amount: ₹0.00'),
  );
  expect(dialog).toHaveAccessibleDescription(
    expect.stringContaining('₹105.00 will no longer be due'),
  );
  expect(dialog).toHaveAccessibleDescription(
    expect.stringContaining('No payments will be reversed'),
  );
  const confirm = within(dialog).getByRole('button', {
    name: 'Delete',
  });
  expect(confirm).toBeDisabled();
  expect(within(dialog).getByRole('textbox')).toBeRequired();
  fireEvent.change(within(dialog).getByRole('textbox'), {
    target: { value: 'Synthetic duplicate Sale' },
  });
  await user.click(confirm);
  expect(await within(dialog).findByRole('alert')).toHaveTextContent(
    'Synthetic stale sale',
  );
  expect(p.onChanged).not.toHaveBeenCalled();
  expect(p.api.getInvoice).not.toHaveBeenCalled();
  await user.dblClick(confirm);
  expect(p.api.moveInvoiceToBin).toHaveBeenCalledTimes(2);
  const calls = vi.mocked(p.api.moveInvoiceToBin).mock.calls;
  expect(calls[0][0]).toEqual(calls[1][0]);
  expect(calls[0][0]).toEqual({
    invoiceId: record.id,
    expectedRevision: record.revision,
    reason: 'Synthetic duplicate Sale',
    idempotencyKey: expect.any(String),
  });
  await user.keyboard('{Escape}');
  expect(screen.getByRole('dialog')).toBeVisible();
  await act(async () => finish());
  await waitFor(() => expect(p.onChanged).toHaveBeenCalledWith(after));
  expect(p.api.getInvoice).toHaveBeenCalledWith(record.id);
  expect(p.api.cancelInvoice).not.toHaveBeenCalled();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(
    screen.getByText(`Bill moved to the Recycle Bin · ${record.invoiceNumber}`),
  ).toBeVisible();
});

it('cancels Delete without a financial call and restores keyboard focus', async () => {
  const user = userEvent.setup();
  const p = props();
  render(<InvoiceDetail {...p} />, { wrapper: ToastProvider });
  const opener = screen.getByRole('button', { name: 'Delete' });
  await user.click(opener);
  const dialog = screen.getByRole('dialog', { name: 'Delete transaction?' });
  const reason = within(dialog).getByRole('textbox');
  // Ready to type the reason; the red button never has the focus first.
  await waitFor(() => expect(reason).toHaveFocus());
  fireEvent.change(reason, { target: { value: '   ' } });
  expect(within(dialog).getByRole('button', { name: 'Delete' })).toBeDisabled();
  fireEvent.submit(reason.closest('form')!);
  expect(p.api.moveInvoiceToBin).not.toHaveBeenCalled();
  await user.type(reason, 'Synthetic cancellation of Delete');
  expect(within(dialog).getByRole('button', { name: 'Delete' })).toBeEnabled();
  await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  await waitFor(() => expect(opener).toHaveFocus());
  expect(p.api.moveInvoiceToBin).not.toHaveBeenCalled();
  expect(p.api.cancelInvoice).not.toHaveBeenCalled();
  expect(p.api.getInvoice).not.toHaveBeenCalled();
  expect(p.onChanged).not.toHaveBeenCalled();
});

it.each([
  { receivedPaise: '1', title: 'Paid Sales' },
  {
    imported: {
      batchId: 'synthetic',
      sourceId: 's',
      sourceVersion: 'v',
      sourceState: 'active',
      taxPaise: '0',
      settlementDiscountPaise: '0',
      paymentTerms: '',
      dispatchStatus: '',
      unresolvedItemLines: [],
    },
    title: 'Imported Sales',
  },
  {
    totalPaise: '0',
    balancePaise: '0',
    title: 'Deleting zero-total Sales is not yet supported',
  },
  { status: 'CANCELLED' as const, title: 'Only issued Sales' },
])('disables $title without calling backend', ({ title, ...overrides }) => {
  const p = props({ ...record, ...overrides });
  render(<InvoiceDetail {...p} />, { wrapper: ToastProvider });
  const move = screen.getByRole('button', { name: 'Delete' });
  expect(move).toBeDisabled();
  expect(move).toHaveAttribute('title', expect.stringContaining(title));
  if (overrides.totalPaise === '0')
    expect(
      screen.getByRole('button', { name: 'Cancel invoice' }),
    ).toBeEnabled();
  expect(p.api.moveInvoiceToBin).not.toHaveBeenCalled();
});

it('keeps ordinary zero-total Cancel distinct from bin intent', async () => {
  const user = userEvent.setup();
  const p = props({ ...record, totalPaise: '0', balancePaise: '0' });
  p.api.cancelInvoice = vi
    .fn()
    .mockResolvedValue({ ...p.invoice, status: 'CANCELLED', revision: 2 });
  render(<InvoiceDetail {...p} />, { wrapper: ToastProvider });
  await user.click(screen.getByRole('button', { name: 'Cancel invoice' }));
  await user.type(
    screen.getByRole('textbox'),
    'Synthetic ordinary cancellation',
  );
  await user.click(
    screen.getByRole('button', { name: 'Confirm cancellation' }),
  );
  await waitFor(() => expect(p.onChanged).toHaveBeenCalledOnce());
  expect(p.api.cancelInvoice).toHaveBeenCalledOnce();
  expect(p.api.moveInvoiceToBin).not.toHaveBeenCalled();
});

it('reports a committed move refresh failure and reloads via the identical idempotent request', async () => {
  const user = userEvent.setup();
  const p = props();
  p.api.moveInvoiceToBin = vi.fn().mockResolvedValue({});
  p.api.getInvoice = vi
    .fn()
    .mockRejectedValueOnce(new Error('Synthetic reload failure'))
    .mockResolvedValueOnce({ ...record, status: 'CANCELLED', revision: 2 });
  render(<InvoiceDetail {...p} />, { wrapper: ToastProvider });
  await user.click(screen.getByRole('button', { name: 'Delete' }));
  await user.type(screen.getByRole('textbox'), 'Synthetic Sale correction');
  await user.click(screen.getByRole('button', { name: 'Delete' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Deleted. Saved in Recycle Bin. The bill was cancelled and ₹105.00 is no longer due. This page could not be read again. Press Delete again',
  );
  expect(p.onChanged).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Delete' }));
  await waitFor(() => expect(p.onChanged).toHaveBeenCalledOnce());
  const calls = vi.mocked(p.api.moveInvoiceToBin).mock.calls;
  expect(calls[0][0]).toEqual(calls[1][0]);
});
