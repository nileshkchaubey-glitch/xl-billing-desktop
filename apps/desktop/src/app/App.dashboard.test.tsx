import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import App from './App';
import {
  business,
  draft,
  item,
  makeApi,
  party,
  record,
} from '../features/invoice-entry/InvoiceEditor.fixtures';

describe('Dashboard workspace navigation', () => {
  it('keeps the session period and opens an actual report with the same scope', async () => {
    const api = makeApi();
    const user = userEvent.setup();
    render(<App api={api} />);
    await user.click(await screen.findByRole('button', { name: 'Dashboard' }));
    await user.selectOptions(screen.getByLabelText('Period'), 'Previous month');
    await waitFor(() =>
      expect(screen.queryByRole('status')).not.toBeInTheDocument(),
    );
    const selected = vi.mocked(api.dashboard).mock.calls.at(-1)?.[0];
    expect(selected).toBeDefined();
    await user.click(screen.getByRole('button', { name: 'View invoices →' }));
    await waitFor(() =>
      expect(api.financialReport).toHaveBeenCalledWith({
        kind: 'SALES',
        partyId: null,
        ...selected,
        asOfDate: selected?.toDate,
        offset: 0,
        limit: 50,
      }),
    );
    await user.click(screen.getByRole('button', { name: 'Dashboard' }));
    expect(screen.getByLabelText('Period')).toHaveValue('Previous month');
    await user.keyboard('{F2}');
    expect(
      screen.getByRole('heading', { name: 'New Sale' }),
    ).toBeInTheDocument();
  });
  it('preserves draft resume and guards leaving an edited invoice for Dashboard', async () => {
    const api = makeApi({
      bootstrap: vi.fn().mockResolvedValue({
        business,
        parties: [party],
        items: [item],
        invoices: [],
        draft,
      }),
    });
    const user = userEvent.setup();
    render(<App api={api} />);
    await user.click(
      await screen.findByRole('button', { name: 'Resume draft' }),
    );
    fireEvent.change(screen.getByLabelText('Qty 1', { exact: true }), {
      target: { value: '26' },
    });
    await user.click(screen.getByRole('button', { name: 'Dashboard' }));
    expect(
      screen.getByRole('dialog', { name: 'Discard unsaved invoice?' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Continue editing' }));
    expect(screen.getByLabelText('Qty 1', { exact: true })).toHaveValue('26');
    expect(api.clearDraft).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Dashboard' }));
    await user.click(screen.getByRole('button', { name: 'Discard invoice' }));
    await screen.findByRole('heading', { name: 'Dashboard' });
    expect(api.clearDraft).toHaveBeenCalledOnce();
  });
});

it('prefills Payment-In and statements from dashboard overdue follow-ups', async () => {
  const api = makeApi();
  vi.mocked(api.financialReport).mockResolvedValue({
    ...(await api.financialReport({
      kind: 'RECEIVABLES',
      partyId: null,
      fromDate: null,
      toDate: null,
      asOfDate: '2026-10-29',
      offset: 0,
      limit: 200,
    })),
    totalRows: 1,
    rows: [
      {
        id: record.id,
        kind: 'INVOICE',
        reference: record.invoiceNumber,
        date: '2026-10-01',
        dueDate: '2026-10-02',
        partyId: party.id,
        partyName: party.name,
        debitPaise: '10000',
        creditPaise: '0',
        balancePaise: '10000',
        agingBucket: 'OVERDUE',
      },
    ],
  });
  const user = userEvent.setup();
  render(<App api={api} />);
  await user.click(await screen.findByRole('button', { name: 'Dashboard' }));
  await user.click(
    await screen.findByRole('button', {
      name: `Receive payment from ${party.name}`,
    }),
  );
  expect(await screen.findByRole('combobox', { name: 'Party' })).toHaveValue(
    party.id,
  );
  expect(screen.getByLabelText('Receipt amount (₹)')).toHaveValue('');
  expect(api.createPayment).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Dashboard' }));
  await user.click(
    await screen.findByRole('button', {
      name: `View statement for ${party.name}`,
    }),
  );
  await waitFor(() =>
    expect(api.financialReport).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'STATEMENT', partyId: party.id }),
    ),
  );
});

it.each(['ISSUED', 'CANCELLED'] as const)(
  'rechecks the current %s invoice before Dashboard Receive',
  async (status) => {
    const api = makeApi();
    const dashboard = vi.mocked(api.dashboard).getMockImplementation()!;
    vi.mocked(api.dashboard).mockImplementation(async (...args) => ({
      ...(await dashboard(...args)),
      recentInvoices: [
        {
          id: record.id,
          kind: 'INVOICE',
          reference: record.invoiceNumber,
          date: record.invoiceDate,
          dueDate: null,
          partyId: party.id,
          partyName: party.name,
          debitPaise: '10000',
          creditPaise: '0',
          balancePaise: '10000',
          agingBucket: 'CURRENT',
        },
      ],
    }));
    vi.mocked(api.getInvoice).mockResolvedValue({
      ...record,
      status,
      balancePaise: status === 'ISSUED' ? '10000' : '0',
    });
    vi.mocked(api.financialReport).mockResolvedValue({
      datasetToken: 'synthetic-dashboard-payment',
      debitPaise: '10000',
      creditPaise: '0',
      balancePaise: '10000',
      openingBalancePaise: '0',
      closingBalancePaise: '10000',
      totalRows: 1,
      rows: [
        {
          id: record.id,
          kind: 'INVOICE',
          reference: record.invoiceNumber,
          date: record.invoiceDate,
          dueDate: null,
          partyId: party.id,
          partyName: party.name,
          debitPaise: '10000',
          creditPaise: '0',
          balancePaise: '10000',
          agingBucket: 'CURRENT',
        },
      ],
    });
    const user = userEvent.setup();
    render(<App api={api} />);
    await user.click(await screen.findByRole('button', { name: 'Dashboard' }));
    await user.click(
      await screen.findByRole('button', {
        name: `Receive payment for invoice ${record.invoiceNumber}`,
      }),
    );
    expect(api.getInvoice).toHaveBeenCalledWith(record.id);
    if (status === 'ISSUED') {
      expect(
        await screen.findByRole('combobox', { name: 'Party' }),
      ).toHaveValue(party.id);
      await waitFor(() =>
        expect(screen.getByLabelText('Receipt amount (₹)')).toHaveValue(
          '100.00',
        ),
      );
      expect(
        screen.getByLabelText(`Allocate to ${record.invoiceNumber}`),
      ).toHaveValue('100.00');
    } else {
      expect(
        await screen.findByText(
          'This invoice is already paid or cancelled. Refresh Sales.',
        ),
      ).toBeVisible();
      expect(screen.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
    }
    expect(api.createPayment).not.toHaveBeenCalled();
  },
);
