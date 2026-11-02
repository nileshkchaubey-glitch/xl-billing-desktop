import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import type { FinancialReport } from '../../../../packages/contracts';
import {
  business,
  draft,
  item,
  makeApi,
  party,
  record,
} from '../features/invoice-entry/InvoiceEditor.fixtures';
import App from './App';

const owedParty = {
  ...party,
  id: 'owed-party',
  name: 'Synthetic Owed Party',
  outstandingPaise: '15000',
};
const receivables: FinancialReport = {
  datasetToken: 'synthetic-payment-shortcut',
  debitPaise: '15000',
  creditPaise: '0',
  balancePaise: '15000',
  openingBalancePaise: '0',
  closingBalancePaise: '15000',
  rows: [
    {
      id: 'invoice-debt',
      kind: 'INVOICE',
      reference: 'SYN/001',
      balancePaise: '10000',
      date: '2026-10-18',
      partyId: owedParty.id,
      partyName: owedParty.name,
      debitPaise: '10000',
      creditPaise: '0',
      dueDate: null,
      agingBucket: 'CURRENT',
    },
    {
      id: 'opening-debt',
      kind: 'OPENING',
      reference: 'Opening synthetic',
      balancePaise: '5000',
      date: '2026-10-18',
      partyId: owedParty.id,
      partyName: owedParty.name,
      debitPaise: '5000',
      creditPaise: '0',
      dueDate: null,
      agingBucket: 'CURRENT',
    },
  ],
  totalRows: 2,
};

it('opens the chosen Party with unpaid invoices/openings and empty entry, then keeps ordinary Payment-In unselected', async () => {
  const user = userEvent.setup();
  const api = makeApi({
    bootstrap: vi.fn().mockResolvedValue({
      business,
      parties: [party, owedParty],
      items: [item],
      invoices: [],
      draft: null,
    }),
    financialReport: vi.fn().mockResolvedValue(receivables),
  });
  render(<App api={api} />);
  await user.click(await screen.findByRole('button', { name: 'Parties' }));
  expect(
    screen.queryByRole('button', { name: `Receive Payment for ${party.name}` }),
  ).not.toBeInTheDocument();
  await user.click(
    screen.getByRole('button', { name: `Select Party ${owedParty.name}` }),
  );
  await user.click(
    screen.getByRole('button', {
      name: `Receive Payment for ${owedParty.name}`,
    }),
  );
  expect(
    await screen.findByRole('heading', { name: 'Payment-In' }),
  ).toBeVisible();
  expect(screen.getByRole('combobox', { name: 'Party' })).toHaveValue(
    owedParty.id,
  );
  expect(await screen.findByLabelText('Allocate to SYN/001')).toHaveValue('');
  expect(screen.getByLabelText('Allocate to Opening synthetic')).toHaveValue(
    '',
  );
  expect(screen.getByLabelText('Receipt amount (₹)')).toHaveValue('');
  expect(api.financialReport).toHaveBeenCalledWith(
    expect.objectContaining({
      kind: 'RECEIVABLES',
      partyId: owedParty.id,
      offset: 0,
      limit: 200,
    }),
  );
  expect(api.listPayments).toHaveBeenCalledWith(
    expect.objectContaining({ partyId: owedParty.id, offset: 0 }),
  );
  expect(api.createPayment).not.toHaveBeenCalled();
  expect(api.clearDraft).not.toHaveBeenCalled();

  await user.click(screen.getByRole('button', { name: 'Parties' }));
  vi.mocked(api.financialReport).mockClear();
  await user.click(screen.getByRole('button', { name: 'Payment-In' }));
  expect(screen.getByRole('combobox', { name: 'Party' })).toHaveValue('');
  expect(screen.getByLabelText('Receipt amount (₹)')).toHaveValue('');
  expect(
    screen.queryByLabelText('Allocate to SYN/001'),
  ).not.toBeInTheDocument();
  expect(api.financialReport).not.toHaveBeenCalled();
  await waitFor(() =>
    expect(api.listPayments).toHaveBeenLastCalledWith(
      expect.objectContaining({ partyId: null }),
    ),
  );
});

it('cancelled navigation preserves an unsaved invoice and cannot preselect a Party on later ordinary Payment-In', async () => {
  const user = userEvent.setup();
  const api = makeApi({
    bootstrap: vi.fn().mockResolvedValue({
      business,
      parties: [party, owedParty],
      items: [item],
      invoices: [],
      draft,
    }),
  });
  render(<App api={api} />);
  await user.click(await screen.findByRole('button', { name: 'Resume draft' }));
  const quantity = screen.getByRole('textbox', { name: 'Qty 1' });
  await user.clear(quantity);
  await user.type(quantity, '27');
  await user.click(screen.getByRole('button', { name: 'Parties' }));
  expect(
    screen.getByRole('dialog', { name: 'Discard unsaved invoice?' }),
  ).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Continue editing' }));
  expect(quantity).toHaveValue('27');
  expect(screen.getByRole('combobox', { name: 'Party' })).toHaveValue(
    party.name,
  );
  expect(api.clearDraft).not.toHaveBeenCalled();
  expect(api.createPayment).not.toHaveBeenCalled();
  expect(api.financialReport).not.toHaveBeenCalled();

  await user.click(screen.getByRole('button', { name: 'Parties' }));
  await user.keyboard('{Escape}');
  expect(quantity).toHaveValue('27');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(api.clearDraft).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Payment-In' }));
  await user.click(screen.getByRole('button', { name: 'Discard invoice' }));
  expect(
    await screen.findByRole('heading', { name: 'Payment-In' }),
  ).toBeVisible();
  expect(screen.getByRole('combobox', { name: 'Party' })).toHaveValue('');
  expect(screen.getByLabelText('Receipt amount (₹)')).toHaveValue('');
  expect(api.clearDraft).toHaveBeenCalledOnce();
  expect(api.financialReport).not.toHaveBeenCalled();
});

it('routes Sales Quick Payment using the saved invoice Party ID and prefills only its fresh due', async () => {
  const user = userEvent.setup();
  const invoice = {
    ...record,
    id: 'invoice-debt',
    invoiceNumber: 'SYN/001',
    partyId: owedParty.id,
    partyName: owedParty.name,
    totalPaise: '10000',
    receivedPaise: '0',
    balancePaise: '10000',
  };
  const getInvoice = vi.fn().mockResolvedValue(invoice);
  const createPayment = vi.fn();
  const api = makeApi({
    bootstrap: vi.fn().mockResolvedValue({
      business,
      parties: [party, owedParty],
      items: [item],
      invoices: [{ ...invoice, imported: false }],
      draft: null,
    }),
    getInvoice,
    createPayment,
    financialReport: vi.fn().mockResolvedValue(receivables),
  });
  render(<App api={api} />);
  await user.click(await screen.findByRole('button', { name: 'Sales' }));
  await user.click(
    screen.getByRole('button', { name: 'Invoice actions for SYN/001' }),
  );
  await user.click(screen.getByRole('menuitem', { name: 'Receive payment' }));
  expect(
    await screen.findByRole('heading', { name: 'Payment-In' }),
  ).toBeVisible();
  expect(getInvoice).toHaveBeenCalledWith('invoice-debt');
  expect(screen.getByRole('combobox', { name: 'Party' })).toHaveValue(
    owedParty.id,
  );
  await waitFor(() =>
    expect(screen.getByLabelText('Receipt amount (₹)')).toHaveValue('100.00'),
  );
  expect(screen.getByLabelText('Allocate to SYN/001')).toHaveValue('100.00');
  expect(screen.getByLabelText('Allocate to Opening synthetic')).toHaveValue(
    '',
  );
  expect(createPayment).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Sales' }));
  await user.click(screen.getByRole('button', { name: 'Payment-In' }));
  expect(screen.getByRole('combobox', { name: 'Party' })).toHaveValue('');
  expect(screen.getByLabelText('Receipt amount (₹)')).toHaveValue('');
});

it('refuses stale Sales Quick Payment when Rust reports a cancelled invoice', async () => {
  const user = userEvent.setup();
  const invoice = {
    ...record,
    status: 'CANCELLED' as const,
    balancePaise: '0',
  };
  const api = makeApi({
    bootstrap: vi.fn().mockResolvedValue({
      business,
      parties: [party],
      items: [item],
      invoices: [record],
      draft: null,
    }),
    getInvoice: vi.fn().mockResolvedValue(invoice),
  });
  render(<App api={api} />);
  await user.click(await screen.findByRole('button', { name: 'Sales' }));
  await user.click(
    screen.getByRole('button', {
      name: `Invoice actions for ${record.invoiceNumber}`,
    }),
  );
  await user.click(screen.getByRole('menuitem', { name: 'Receive payment' }));
  expect(await screen.findByText(/already paid or cancelled/)).toBeVisible();
  expect(screen.getByRole('heading', { name: 'Sales' })).toBeVisible();
  expect(api.createPayment).not.toHaveBeenCalled();
});
