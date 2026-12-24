import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import App from './App';
import { openPage } from './testNavigation';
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
    await openPage(user, 'Home');
    await user.selectOptions(screen.getByLabelText('Period'), 'Previous month');
    await waitFor(() =>
      expect(screen.queryByRole('status')).not.toBeInTheDocument(),
    );
    const selected = vi.mocked(api.dashboard).mock.calls.at(-1)?.[0];
    expect(selected).toBeDefined();
    await user.click(screen.getByRole('button', { name: 'See all bills' }));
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
    await openPage(user, 'Home');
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
    await openPage(user, 'Home');
    expect(
      screen.getByRole('dialog', { name: 'Discard changes?' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect(screen.getByLabelText('Qty 1', { exact: true })).toHaveValue('26');
    expect(api.clearDraft).not.toHaveBeenCalled();
    await openPage(user, 'Home');
    await user.click(screen.getByRole('button', { name: 'Discard' }));
    await screen.findByRole('heading', { name: 'Home' });
    expect(api.clearDraft).toHaveBeenCalledOnce();
  });
});

it('opens the stock report and Opening stock from Home', async () => {
  const user = userEvent.setup();
  const api = makeApi();
  const { unmount } = render(<App api={api} />);
  await openPage(user, 'Home');
  await user.click(await screen.findByRole('button', { name: 'Start stock' }));
  expect(screen.getByRole('heading', { name: 'Opening stock' })).toBeVisible();
  unmount();
  vi.mocked(api.stockSummary).mockResolvedValue({
    ...(await api.stockSummary({ asOfDate: null })),
    startDate: '2026-04-01',
  });
  render(<App api={api} />);
  await openPage(user, 'Home');
  await user.click(
    await screen.findByRole('button', { name: 'See stock report' }),
  );
  expect(
    await screen.findByRole('region', { name: 'Stock Summary' }),
  ).toBeVisible();
  // After a look at another report, the button still opens the stock report.
  await user.click(screen.getByRole('button', { name: /^Stock corrections/ }));
  expect(screen.queryByRole('region', { name: 'Stock Summary' })).toBeNull();
  await openPage(user, 'Home');
  await user.click(
    await screen.findByRole('button', { name: 'See stock report' }),
  );
  expect(
    await screen.findByRole('region', { name: 'Stock Summary' }),
  ).toBeVisible();
  // The sidebar opens Reports as before, not the stock report again.
  await openPage(user, 'Home');
  await openPage(user, 'Reports');
  expect(screen.queryByRole('region', { name: 'Stock Summary' })).toBeNull();
});
it.each([
  ['New Purchase', 'Supplier bill no. (optional)'],
  [/^New Sale/, 'Notes (optional)'],
])(
  'opens the normal first report when %s is discarded for Reports (#231)',
  async (form, field) => {
    const user = userEvent.setup();
    const api = makeApi();
    vi.mocked(api.stockSummary).mockResolvedValue({
      ...(await api.stockSummary({ asOfDate: null })),
      startDate: '2026-04-01',
    });
    render(<App api={api} />);
    await openPage(user, 'Home');
    await user.click(
      await screen.findByRole('button', { name: 'See stock report' }),
    );
    await screen.findByRole('region', { name: 'Stock Summary' });
    await openPage(user, form);
    await user.type(await screen.findByLabelText(field), 'typed');
    await openPage(user, 'Reports');
    await user.click(screen.getByRole('button', { name: 'Discard' }));
    expect(
      await screen.findByRole('heading', { name: 'Reports' }),
    ).toBeVisible();
    expect(screen.queryByRole('region', { name: 'Stock Summary' })).toBeNull();
  },
);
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
  await openPage(user, 'Home');
  await user.click(
    await screen.findByRole('button', {
      name: `Receive payment from ${party.name}`,
    }),
  );
  expect(await screen.findByRole('combobox', { name: 'Party' })).toHaveValue(
    party.name,
  );
  expect(screen.getByLabelText('Receipt amount (₹)')).toHaveValue('');
  expect(api.createPayment).not.toHaveBeenCalled();
  await openPage(user, 'Home');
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
    await openPage(user, 'Home');
    await user.click(
      await screen.findByRole('button', {
        name: `Receive payment for bill ${record.invoiceNumber}`,
      }),
    );
    expect(api.getInvoice).toHaveBeenCalledWith(record.id);
    if (status === 'ISSUED') {
      expect(
        await screen.findByRole('combobox', { name: 'Party' }),
      ).toHaveValue(party.name);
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
      expect(screen.getByRole('heading', { name: 'Home' })).toBeVisible();
    }
    expect(api.createPayment).not.toHaveBeenCalled();
  },
);

it('shows Home in the order of this PC and saves a new one', async () => {
  const user = userEvent.setup();
  const order = ['recent', 'now', 'sale', 'plan', 'insights', 'stock'];
  const api = makeApi({ homeOrder: vi.fn().mockResolvedValue(order) });
  const { unmount } = render(<App api={api} />);
  await openPage(user, 'Home');
  const parts = () =>
    [...document.querySelectorAll<HTMLElement>('[data-part]')].map(
      (part) => part.dataset.part,
    );
  await waitFor(() => expect(parts()).toEqual(order));
  screen.getByRole('button', { name: 'Move Last bills' }).focus();
  await user.keyboard('{ArrowDown}');
  expect(await screen.findByText('Order of Home saved')).toBeVisible();
  expect(api.saveHomeOrder).toHaveBeenLastCalledWith([
    'now',
    'recent',
    ...order.slice(2),
  ]);
  // A file that cannot be written: the order stays, and the app says so.
  vi.mocked(api.saveHomeOrder).mockRejectedValue('Only until you close.');
  await user.click(screen.getByRole('button', { name: 'Choose what shows' }));
  const normal = screen.getByRole('button', { name: 'Normal order' });
  await user.click(normal);
  expect(await screen.findByText(/Only until you close/)).toBeVisible();
  expect(parts()).toEqual([...order.slice(1), 'recent']);
  expect(normal).toBeDisabled();
  unmount();
  // A file that cannot be read shows the normal order, with no message.
  render(<App api={makeApi({ homeOrder: vi.fn().mockRejectedValue('x') })} />);
  await openPage(user, 'Home');
  await waitFor(() => expect(parts()).toEqual([...order.slice(1), 'recent']));
});
