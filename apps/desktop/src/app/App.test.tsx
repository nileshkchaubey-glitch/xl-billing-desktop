import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import {
  business,
  draft,
  item,
  makeApi,
  party,
  record,
} from '../features/invoice-entry/InvoiceEditor.fixtures';
import App from './App';
import { openPage } from './testNavigation';

describe('workspace coordination', () => {
  it('finds Pending Payments by keyboard and shows only issued bills with a balance', async () => {
    const user = userEvent.setup();
    const partial = {
      ...record,
      id: 'partial',
      invoiceNumber: 'SYN/PARTIAL',
      totalPaise: '5000',
      receivedPaise: '2000',
      balancePaise: '3000',
      status: 'ISSUED' as const,
    };
    const paid = {
      ...partial,
      id: 'paid',
      invoiceNumber: 'SYN/PAID',
      balancePaise: '0',
    };
    const cancelled = {
      ...partial,
      id: 'cancelled',
      invoiceNumber: 'SYN/CANCELLED',
      status: 'CANCELLED' as const,
    };
    const api = makeApi({
      bootstrap: vi.fn().mockResolvedValue({
        business,
        parties: [party],
        items: [item],
        invoices: [partial, paid, cancelled],
        draft: null,
      }),
    });
    render(<App api={api} />);
    await screen.findByRole('heading', { name: 'New Sale' });
    await user.keyboard('{Control>}k{/Control}');
    const search = screen.getByRole('combobox', { name: 'Open anything' });
    expect(search).toHaveFocus();
    await user.type(search, 'pending');
    expect(screen.queryByRole('button', { name: 'Sale' })).toBeNull();
    await user.keyboard('{Enter}');
    expect(
      await screen.findByRole('heading', { name: 'Pending Payments' }),
    ).toBeVisible();
    expect(screen.getByText('1 matching / 1 saved invoices')).toBeVisible();
    expect(
      screen.getByRole('button', { name: 'Open invoice SYN/PARTIAL' }),
    ).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Open invoice SYN/PAID' }),
    ).toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Open invoice SYN/CANCELLED' }),
    ).toBeNull();
    expect(search).toHaveValue('');
    await user.click(screen.getByRole('button', { name: 'Aging report' }));
    await waitFor(() =>
      expect(api.financialReport).toHaveBeenCalledWith(
        expect.objectContaining({ kind: 'AGING' }),
      ),
    );
  });

  it('searches an Item, traces saved sales and opens existing Invoice Detail', async () => {
    const user = userEvent.setup();
    const api = makeApi({
      itemSalesTrace: vi.fn().mockResolvedValue({
        rows: [
          {
            invoiceId: record.id,
            invoiceNumber: record.invoiceNumber,
            invoiceDate: record.invoiceDate,
            itemName: item.name,
            partyName: party.name,
            imported: false,
            position: 0,
            quantity: '1',
            unit: item.unit,
            ratePaise: '100',
            amountPaise: '100',
          },
        ],
        hasMore: false,
      }),
    });
    render(<App api={api} />);
    await openPage(user, 'Items');
    await user.type(
      screen.getByRole('textbox', { name: 'Search Items' }),
      item.name,
    );
    await user.click(
      screen.getByRole('button', { name: `Sales history of ${item.name}` }),
    );
    await user.click(
      await screen.findByRole('button', {
        name: `Open invoice ${record.invoiceNumber}, line 1`,
      }),
    );
    await waitFor(() => expect(api.getInvoice).toHaveBeenCalledWith(record.id));
    expect(
      await screen.findByRole('button', { name: 'Print invoice' }),
    ).toBeVisible();
    expect(api.itemSalesTrace).toHaveBeenCalledWith({
      itemId: item.id,
      offset: 0,
      limit: 25,
    });
  });
  it('keeps each register search separately on navigation and keeps the register visible when opening an invoice fails', async () => {
    const user = userEvent.setup();
    const api = makeApi({
      bootstrap: vi.fn().mockResolvedValue({
        business,
        parties: [party],
        items: [item],
        invoices: [record],
        draft: null,
      }),
      getInvoice: vi
        .fn()
        .mockRejectedValue(new Error('Synthetic invoice could not be loaded')),
    });
    render(<App api={api} />);
    await screen.findByRole('heading', { name: 'New Sale' });
    await openPage(user, 'Sale');
    await user.type(
      screen.getByRole('textbox', { name: 'Search invoices' }),
      'no matching invoice',
    );
    expect(
      screen.queryByRole('button', {
        name: `Open invoice ${record.invoiceNumber}`,
      }),
    ).not.toBeInTheDocument();

    await openPage(user, 'Parties');
    expect(screen.getByRole('textbox', { name: 'Search Parties' })).toHaveValue(
      '',
    );
    expect(
      screen.getByRole('button', { name: `Select Party ${party.name}` }),
    ).toBeInTheDocument();
    await user.type(
      screen.getByRole('textbox', { name: 'Search Parties' }),
      'no matching party',
    );
    expect(
      screen.queryByRole('button', { name: `Select Party ${party.name}` }),
    ).not.toBeInTheDocument();

    await openPage(user, 'Items');
    expect(screen.getByRole('textbox', { name: 'Search Items' })).toHaveValue(
      '',
    );
    expect(screen.getByRole('cell', { name: item.name })).toBeInTheDocument();
    await user.type(
      screen.getByRole('textbox', { name: 'Search Items' }),
      item.name.toLowerCase(),
    );
    expect(screen.getByRole('cell', { name: item.name })).toBeInTheDocument();

    // #77: each register keeps its own search while the app is open.
    await openPage(user, 'Sale');
    const invoiceSearch = screen.getByRole('textbox', {
      name: 'Search invoices',
    });
    expect(invoiceSearch).toHaveValue('no matching invoice');
    await openPage(user, 'Parties');
    expect(screen.getByRole('textbox', { name: 'Search Parties' })).toHaveValue(
      'no matching party',
    );
    await openPage(user, 'Sale');
    await user.clear(screen.getByRole('textbox', { name: 'Search invoices' }));
    await user.click(
      screen.getByRole('button', {
        name: `Open invoice ${record.invoiceNumber}`,
      }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Synthetic invoice could not be loaded',
    );
    expect(screen.getByRole('heading', { name: 'Sales' })).toBeInTheDocument();
    expect(api.getInvoice).toHaveBeenCalledWith(record.id);
  });

  it('retains a restored invoice when draft discard fails and navigates only after a successful retry', async () => {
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
        .mockRejectedValueOnce(new Error('Synthetic saved draft is locked'))
        .mockRejectedValueOnce(new Error('Synthetic working draft is locked'))
        .mockResolvedValue(undefined),
    });
    render(<App api={api} />);
    await user.click(
      await screen.findByRole('button', { name: 'Discard saved draft' }),
    );
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Discard saved draft' }),
      ).toBeEnabled(),
    );
    expect(
      screen.getByRole('dialog', { name: 'Resume your saved draft?' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Resume draft' }));
    expect(screen.getByRole('textbox', { name: 'Qty 1' })).toHaveValue('25');
    await openPage(user, 'Parties');
    expect(
      screen.getByRole('dialog', { name: 'Discard changes?' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Discard' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Synthetic working draft is locked',
    );
    expect(screen.getByRole('textbox', { name: 'Qty 1' })).toHaveValue('25');
    expect(
      screen.getByRole('heading', { name: 'New Sale' }),
    ).toBeInTheDocument();

    await openPage(user, 'Parties');
    await user.click(screen.getByRole('button', { name: 'Discard' }));
    expect(
      await screen.findByRole('heading', { name: 'Parties' }),
    ).toBeInTheDocument();
    expect(api.clearDraft).toHaveBeenCalledTimes(3);
  });

  it('says when a bill is saved and keeps it in the Save bar of the next New Sale', async () => {
    const user = userEvent.setup();
    const api = makeApi({
      bootstrap: vi.fn().mockResolvedValue({
        business,
        parties: [party],
        items: [item],
        invoices: [],
        draft,
      }),
    });
    render(<App api={api} />);
    await user.click(
      await screen.findByRole('button', { name: 'Resume draft' }),
    );
    expect(screen.queryByText(/Last saved/)).not.toBeInTheDocument();
    await user.keyboard('{F8}');
    expect(
      await screen.findByText(
        `Bill ${record.invoiceNumber} saved · ₹105.00 · ${party.name}`,
      ),
    ).toBeVisible();
    await user.click(screen.getByRole('button', { name: '+ New Sale' }));
    expect(
      screen.getByText(`Last saved: ${record.invoiceNumber} · ₹105.00`),
    ).toBeVisible();
    // Typing starts a new bill, so the line goes away.
    await user.type(screen.getByRole('textbox', { name: 'Qty 1' }), '5');
    expect(screen.queryByText(/Last saved/)).not.toBeInTheDocument();
    await user.keyboard('{Escape}');
    await user.click(await screen.findByRole('button', { name: 'Discard' }));
    // Now on the Sale list: its own New Sale button comes after the sidebar's.
    await user.click(
      (await screen.findAllByRole('button', { name: /New Sale/ })).at(-1)!,
    );
    expect(await screen.findByRole('textbox', { name: 'Qty 1' })).toBeVisible();
    expect(screen.queryByText(/Last saved/)).not.toBeInTheDocument();
  });

  it('releases navigation after saving even when the list refresh fails', async () => {
    const user = userEvent.setup();
    const api = makeApi({
      bootstrap: vi
        .fn()
        .mockResolvedValueOnce({
          business,
          parties: [party],
          items: [item],
          invoices: [],
          draft,
        })
        .mockRejectedValueOnce(new Error('Synthetic refresh failed')),
    });
    render(<App api={api} />);
    await user.click(
      await screen.findByRole('button', { name: 'Resume draft' }),
    );
    await user.click(screen.getByRole('button', { name: /Save invoice/ }));
    expect(
      await screen.findByRole('heading', { name: record.invoiceNumber }),
    ).toBeInTheDocument();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The bill is saved, but the lists are old. Open the app again. Synthetic refresh failed',
    );
    expect(screen.getByRole('button', { name: 'Sale' })).toBeEnabled();
    await openPage(user, 'Sale');
    expect(screen.getByRole('heading', { name: 'Sales' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(api.clearDraft).not.toHaveBeenCalled();
  });

  it('retries bootstrap and enters the workspace after business setup', async () => {
    const user = userEvent.setup();
    const api = makeApi({
      bootstrap: vi
        .fn()
        .mockRejectedValueOnce(new Error('Synthetic database could not open'))
        .mockResolvedValueOnce({
          business: null,
          parties: [],
          items: [],
          invoices: [],
          draft: null,
        }),
    });
    render(<App api={api} />);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Synthetic database could not open',
    );
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByRole('heading', { name: 'Set up your business' });
    expect(screen.queryByText(/Import Existing Data/i)).not.toBeInTheDocument();
    fireEvent.change(
      await screen.findByRole('textbox', { name: 'Business name' }),
      { target: { value: business.name } },
    );
    await user.click(
      screen.getByRole('button', { name: 'Save business & start' }),
    );
    expect(
      await screen.findByRole('heading', { name: 'New Sale' }),
    ).toBeInTheDocument();
    expect(api.saveBusiness).toHaveBeenCalledWith({
      name: business.name,
      address: '',
      phone: '',
    });
  });
});

it('reloads the saved entry preset and keeps billing inputs in their existing tab order', async () => {
  const user = userEvent.setup();
  let preferences: import('../../../../packages/contracts').WorkspacePreferences =
    {
      density: 'COMFORTABLE',
      salesColumns: 'DETAILED',
      entryColumns: 'STANDARD',
    };
  const api = makeApi({
    getPreferences: vi.fn().mockImplementation(async () => preferences),
    savePreferences: vi.fn().mockImplementation(async (input) => {
      preferences = input;
      return input;
    }),
  });
  const first = render(<App api={api} />);
  await screen.findByRole('heading', { name: 'New Sale' });
  expect(
    screen.queryByRole('columnheader', { name: 'Brand / packing' }),
  ).not.toBeInTheDocument();
  await openPage(user, 'Settings');
  await user.click(screen.getByRole('link', { name: 'Business & Layout' }));
  await user.selectOptions(
    screen.getByRole('combobox', { name: 'Columns in New Sale' }),
    'DETAILS',
  );
  await user.click(screen.getByRole('button', { name: 'Save screen layout' }));
  await screen.findByText('Screen layout saved');
  first.unmount();
  render(<App api={api} />);
  await screen.findByRole('heading', { name: 'New Sale' });
  expect(
    screen.getByRole('columnheader', { name: 'Brand / packing' }),
  ).toBeInTheDocument();
  const packs = screen.getByRole('textbox', { name: 'Packs 1' });
  act(() => packs.focus());
  await user.tab();
  expect(screen.getByRole('textbox', { name: 'Qty 1' })).toHaveFocus();
  await user.tab();
  expect(screen.getByRole('textbox', { name: 'Rate 1' })).toHaveFocus();
  await user.tab();
  expect(screen.getByRole('button', { name: 'Remove row 1' })).toHaveFocus();
});

it('refreshes the invoice Party picker from the City update result without changing identity or draft state', async () => {
  const user = userEvent.setup();
  const updatedParty = {
    ...party,
    city: 'New Example City',
    outstandingPaise: '9701',
  };
  const api = makeApi({
    updatePartyCity: vi.fn().mockResolvedValue(updatedParty),
  });
  render(<App api={api} />);
  await screen.findByRole('heading', { name: 'New Sale' });
  await openPage(user, 'Parties');
  await user.click(
    screen.getByRole('button', { name: `Edit City for ${party.name}` }),
  );
  await user.type(
    screen.getByRole('textbox', { name: 'City (optional)' }),
    'New Example City',
  );
  await user.click(screen.getByRole('button', { name: 'Save City' }));
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
  );
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: `Edit City for ${party.name}` }),
    ).toHaveFocus(),
  );
  expect(
    screen.getByRole('button', { name: `Select Party ${party.name}` }),
  ).toHaveTextContent('New Example City');
  expect(screen.getByRole('cell', { name: '₹97.01' })).toBeVisible();
  expect(api.updatePartyCity).toHaveBeenCalledWith({
    partyId: party.id,
    city: 'New Example City',
  });
  await openPage(user, /^New Sale/);
  await user.type(
    screen.getByRole('combobox', { name: 'Party' }),
    'New Example City',
  );
  const option = screen.getByRole('option', { name: new RegExp(party.name) });
  expect(option).toHaveTextContent('Current outstanding: ₹97.01');
  await user.keyboard('{Enter}');
  expect(screen.getByRole('combobox', { name: 'Party' })).toHaveValue(
    party.name,
  );
  expect(api.clearDraft).not.toHaveBeenCalled();
  expect(api.createInvoice).not.toHaveBeenCalled();
});

it('keeps workspace navigation disabled during backup verification and unlocks after failure', async () => {
  const user = userEvent.setup();
  let rejectBackup: (reason: Error) => void = () => {};
  const api = makeApi({
    bootstrap: vi.fn().mockResolvedValue({
      business,
      parties: [party],
      items: [item],
      invoices: [],
      draft: null,
    }),
    createManualBackup: vi.fn().mockImplementation(
      () =>
        new Promise((_resolve, reject) => {
          rejectBackup = reject;
        }),
    ),
  });
  render(<App api={api} />);
  await screen.findByRole('heading', { name: 'New Sale' });
  await openPage(user, 'Settings');
  await user.click(screen.getByRole('link', { name: 'Backup & Restore' }));
  await user.click(screen.getByText('Technical Details'));
  await user.type(
    screen.getByLabelText('Backup location (advanced)'),
    'C:\\Synthetic',
  );
  await user.click(screen.getByRole('button', { name: 'Backup Now' }));
  expect(screen.getByRole('button', { name: /New Sale/ })).toBeDisabled();
  await act(async () => rejectBackup(new Error('Synthetic disk failure')));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Synthetic disk failure',
  );
  expect(screen.getByRole('button', { name: /New Sale/ })).toBeEnabled();
});

it('keeps dashboard presentation choices when moving between workspace screens', async () => {
  const user = userEvent.setup();
  const api = makeApi();
  const empty = vi.mocked(api.dashboard).getMockImplementation()!;
  vi.mocked(api.dashboard).mockImplementation(async (period, comparison) => ({
    ...(await empty(period, comparison)),
    invoiceCount: 1,
    salesPaise: '10000',
    series: [{ date: period.fromDate, invoiceCount: 1, salesPaise: '10000' }],
  }));
  render(<App api={api} />);
  await screen.findByRole('heading', { name: 'New Sale' });
  const openDashboard = () => openPage(user, /^Home$/);
  await openDashboard();
  await user.click(await screen.findByRole('button', { name: 'Table' }));
  expect(
    await screen.findByRole('region', { name: 'Exact sales chart values' }),
  ).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Choose what shows' }));
  await user.click(screen.getByRole('switch', { name: 'Last bills' }));
  expect(screen.queryByRole('heading', { name: 'Last bills' })).toBeNull();
  expect(screen.getByTestId('dashboard-sales')).toBeVisible();

  await openPage(user, /^Sale$/);
  await openDashboard();
  expect(await screen.findByRole('button', { name: 'Table' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await user.click(
    screen.getByRole('button', { name: 'Choose what shows 1 hidden' }),
  );
  expect(screen.getByRole('switch', { name: 'Last bills' })).not.toBeChecked();
  expect(screen.queryByRole('heading', { name: 'Last bills' })).toBeNull();
});
