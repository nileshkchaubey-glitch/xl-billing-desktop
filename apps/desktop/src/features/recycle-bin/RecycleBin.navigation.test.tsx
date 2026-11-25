import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import type { Bootstrap } from '../../../../../packages/contracts';
import App from '../../app/App';
import {
  business,
  draft,
  item,
  makeApi,
  party,
  record,
} from '../invoice-entry/InvoiceEditor.fixtures';

it('opens an empty Bin without reading payments or reclassifying cancelled/imported invoices', async () => {
  const user = userEvent.setup();
  const bootstrap: Bootstrap = {
    business,
    parties: [party],
    items: [item],
    invoices: [{ ...record, status: 'CANCELLED', imported: true }],
    draft: null,
  };
  const api = makeApi({
    bootstrap: vi.fn().mockResolvedValue(bootstrap),
    listPayments: vi
      .fn()
      .mockRejectedValue(new Error('Bin must not read receipts')),
  });
  render(<App api={api} />);
  await screen.findByRole('heading', { name: 'New Sale' });
  await user.click(screen.getByRole('button', { name: 'Show navigation' }));
  const navigation = screen.getByRole('button', { name: 'Recycle Bin' });
  await user.click(navigation);
  expect(screen.getByRole('heading', { name: 'Recycle Bin' })).toBeVisible();
  expect(navigation).toHaveAttribute('aria-current', 'page');
  expect(
    screen.getByRole('navigation', { name: 'Main navigation' }),
  ).toBeVisible();
  expect(
    await screen.findByText('No deleted transactions yet'),
  ).toHaveTextContent('No deleted transactions yet');
  expect(screen.queryByRole('radio')).not.toBeInTheDocument();
  expect(screen.queryByText(record.invoiceNumber)).not.toBeInTheDocument();
  expect(api.bootstrap).toHaveBeenCalledTimes(1);
  expect(api.listRecycleBinEntries).toHaveBeenCalledOnce();
  expect(api.listPayments).not.toHaveBeenCalled();
  expect(api.getInvoice).not.toHaveBeenCalled();
  expect(api.legacyArchive).not.toHaveBeenCalled();
  expect(api.cancelInvoice).not.toHaveBeenCalled();
  expect(api.reversePayment).not.toHaveBeenCalled();
  expect(api.createPayment).not.toHaveBeenCalled();
  expect(api.createInvoice).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Sales' }));
  expect(screen.getByRole('heading', { name: 'Sales' })).toBeVisible();
  await user.click(navigation);
  await waitFor(() =>
    expect(api.listRecycleBinEntries).toHaveBeenCalledTimes(2),
  );
});

it('keeps the existing unsaved draft guard, cancel, failure and retry when navigating to the Bin', async () => {
  const user = userEvent.setup();
  const api = makeApi({
    bootstrap: vi.fn().mockResolvedValue({
      business,
      parties: [party],
      items: [item],
      invoices: [],
      draft,
    }),
    clearDraft: vi
      .fn()
      .mockRejectedValueOnce(new Error('Synthetic draft is locked'))
      .mockResolvedValue(undefined),
  });
  render(<App api={api} />);
  await user.click(await screen.findByRole('button', { name: 'Resume draft' }));
  await user.click(screen.getByRole('button', { name: 'Show navigation' }));
  await user.click(screen.getByRole('button', { name: 'Recycle Bin' }));
  expect(
    screen.getByRole('dialog', { name: 'Discard unsaved invoice?' }),
  ).toBeVisible();
  expect(
    screen.queryByRole('heading', { name: 'Recycle Bin' }),
  ).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Continue editing' }));
  expect(screen.getByRole('textbox', { name: 'Qty 1' })).toHaveValue('25');
  expect(api.clearDraft).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Recycle Bin' }));
  await user.click(screen.getByRole('button', { name: 'Discard invoice' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Synthetic draft is locked',
  );
  expect(screen.getByRole('textbox', { name: 'Qty 1' })).toHaveValue('25');
  expect(
    screen.queryByRole('heading', { name: 'Recycle Bin' }),
  ).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Recycle Bin' }));
  await user.click(screen.getByRole('button', { name: 'Discard invoice' }));
  await waitFor(() =>
    expect(screen.getByRole('heading', { name: 'Recycle Bin' })).toBeVisible(),
  );
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(api.clearDraft).toHaveBeenCalledTimes(2);
  expect(api.listPayments).not.toHaveBeenCalled();
  expect(api.cancelInvoice).not.toHaveBeenCalled();
  expect(api.reversePayment).not.toHaveBeenCalled();
});

it('reloads the real Bin after a successful Payment-In move and refreshes bootstrap', async () => {
  const user = userEvent.setup();
  const payment = {
    id: 'synthetic-payment',
    partyId: party.id,
    partyName: party.name,
    idempotencyKey: 'synthetic-independent',
    amountPaise: '100',
    paymentDate: '2026-11-05',
    method: 'Cash',
    reference: 'SYN-PAYMENT',
    notes: '',
    allocations: [{ invoiceId: 'synthetic-sale', amountPaise: '100' }],
    status: 'ACTIVE',
    reversalReason: null,
    reversedAt: null,
    createdAt: '2026-11-05',
  };
  const entry = {
    id: 'synthetic-bin',
    partyName: party.name,
    reference: payment.reference,
    transactionType: 'Payment-In',
    transactionDate: payment.paymentDate,
    deletedOn: '2026-11-05',
    paymentMethod: payment.method,
    amountPaise: payment.amountPaise,
  };
  const api = makeApi({
    listPayments: vi.fn().mockResolvedValue({
      rows: [payment],
      totalRows: 1,
      activeTotalPaise: '100',
    }),
    listRecycleBinEntries: vi
      .fn()
      .mockResolvedValueOnce([])
      .mockResolvedValue([entry]),
    movePaymentToBin: vi.fn().mockResolvedValue(entry),
  });
  render(<App api={api} />);
  await screen.findByRole('heading', { name: 'New Sale' });
  await user.click(screen.getByRole('button', { name: 'Show navigation' }));
  await user.click(screen.getByRole('button', { name: 'Recycle Bin' }));
  await screen.findByText('No deleted transactions yet');
  await user.click(screen.getByRole('button', { name: 'Payment-In' }));
  await user.click(await screen.findByRole('button', { name: 'Delete' }));
  await user.type(screen.getByRole('textbox'), 'Synthetic correction');
  await user.click(screen.getByRole('button', { name: 'Delete' }));
  await waitFor(() => expect(api.bootstrap).toHaveBeenCalledTimes(2));
  await user.click(screen.getByRole('button', { name: 'Recycle Bin' }));
  expect(
    await screen.findByRole('cell', { name: 'SYN-PAYMENT' }),
  ).toBeVisible();
  expect(api.listRecycleBinEntries).toHaveBeenCalledTimes(2);
  expect(api.reversePayment).not.toHaveBeenCalled();
});
