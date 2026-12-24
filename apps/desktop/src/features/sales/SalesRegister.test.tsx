import { useState } from 'react';
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import type {
  InvoiceSummary,
  WorkspacePreferences,
} from '../../../../../packages/contracts';
import { record } from '../invoice-entry/InvoiceEditor.fixtures';
import { displayDate, todayInIndia } from '../../lib/money';
import { SalesRegister } from './SalesRegister';
import { type SalesPreferencesApi } from './salesColumnWidths';

/** Header and invoice rows; the total row (tfoot) is checked on its own. */
function tableRows(table: HTMLElement = screen.getByRole('table')) {
  return within(table)
    .getAllByRole('row')
    .filter((row) => row.parentElement?.tagName !== 'TFOOT');
}

vi.mock('../../services/billing-api', () => ({
  nativeBillingApi: {
    getPreferences: async () => ({
      density: 'COMFORTABLE',
      salesColumns: 'STANDARD',
    }),
    savePreferences: async (input: WorkspacePreferences) => input,
  },
}));

function widthPreferences(
  initial: WorkspacePreferences = {
    density: 'COMFORTABLE',
    salesColumns: 'STANDARD',
  },
) {
  let saved = initial;
  const api: SalesPreferencesApi = {
    getPreferences: vi.fn(async () => saved),
    savePreferences: vi.fn(async (input) => {
      saved = input;
      return input;
    }),
  };
  return api;
}

const summaryRecord: InvoiceSummary = {
  ...record,
  imported: Boolean(record.imported),
};

function renderWidths(
  api: SalesPreferencesApi,
  invoices: InvoiceSummary[] = [summaryRecord],
) {
  return render(
    <SalesRegister
      api={api}
      invoices={invoices}
      search=""
      onSearch={vi.fn()}
      onNewSale={vi.fn()}
      onOpenInvoice={vi.fn()}
    />,
  );
}

async function readyHandle(label = 'Party') {
  const handle = screen.getByRole('separator', {
    name: `Resize ${label} column`,
  });
  await waitFor(() => expect(handle).toHaveAttribute('aria-disabled', 'false'));
  return handle;
}

it('follows due dates alongside payment state and counts a bill without one from its bill date', async () => {
  const user = userEvent.setup();
  const today = todayInIndia();
  const invoices = [
    ['2000-01-01', '2000-01-01'],
    ['2000-01-01', today],
    ['2000-01-01', '2999-01-01'],
    ['2000-01-01', null],
    [today, null],
  ].map(([invoiceDate, dueDate], index) => ({
    ...summaryRecord,
    id: 'due-' + index,
    invoiceNumber: 'DUE-' + index,
    invoiceDate: invoiceDate!,
    dueDate,
    receivedPaise: index === 0 ? '500' : '0',
    balancePaise: index === 0 ? '10000' : '10500',
  }));
  render(
    <SalesRegister
      api={widthPreferences()}
      invoices={invoices}
      search=""
      onSearch={vi.fn()}
      onOpenInvoice={vi.fn()}
      onNewSale={vi.fn()}
      pendingPayments
    />,
  );
  const dueDate = screen.getByRole('combobox', { name: 'Due date' });
  const saved = (count: number) =>
    screen.getByText(`${count} matching / 5 saved invoices`);
  const table = within(screen.getByRole('table'));
  expect(
    table.getByText(displayDate(today), { selector: 'time' }),
  ).toHaveAttribute('datetime', today);
  const shown = () =>
    table
      .queryAllByRole('button', { name: /^Open invoice / })
      .map((button) => button.textContent);
  const state = (number: string) =>
    table
      .getByRole('button', { name: `Open invoice ${number}` })
      .closest('tr')!
      .querySelector('.sales-due-date');
  expect(state('DUE-3')).toHaveTextContent(/^Overdue$/);
  expect(state('DUE-3')).toHaveAttribute('data-overdue', 'true');
  expect(state('DUE-4')).toHaveTextContent(/^Due today$/);
  await user.selectOptions(dueDate, 'Overdue');
  expect(shown().sort()).toEqual(['DUE-0', 'DUE-3']);
  expect(saved(2)).toBeVisible();
  await user.selectOptions(screen.getByLabelText('Invoice status'), 'Unpaid');
  expect(shown()).toEqual(['DUE-3']);
  await user.selectOptions(dueDate, 'Due today');
  expect(shown().sort()).toEqual(['DUE-1', 'DUE-4']);
  await user.selectOptions(dueDate, 'Upcoming');
  expect(shown()).toEqual(['DUE-2']);
  await user.selectOptions(dueDate, 'No due date');
  // Still finds the bills that have no Due date saved, late or not.
  expect(shown().sort()).toEqual(['DUE-3', 'DUE-4']);
  await user.click(screen.getByRole('button', { name: 'Clear filters' }));
  expect(saved(5)).toBeVisible();
  expect(screen.getByLabelText('Search invoices')).toHaveFocus();
});

it('searches, filters, sorts and paginates historical and Desktop invoices together', async () => {
  const user = userEvent.setup();
  const invoices: InvoiceSummary[] = Array.from({ length: 28 }, (_, index) => ({
    ...record,
    id: `invoice-${index}`,
    invoiceNumber: `SYN-${index + 1}`,
    invoiceDate: index < 2 ? '2024-01-15' : '2026-10-18',
    imported: index < 2,
    receivedPaise: index === 0 ? '10500' : '0',
    balancePaise: index === 0 ? '0' : index === 1 ? '5500' : '10500',
  }));
  const open = vi.fn();
  function Register() {
    const [search, setSearch] = useState('');
    return (
      <SalesRegister
        invoices={invoices}
        search={search}
        onSearch={setSearch}
        onOpenInvoice={open}
        onNewSale={vi.fn()}
      />
    );
  }
  render(<Register />);
  expect(screen.getByRole('button', { name: 'More filters' })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  expect(screen.queryByRole('combobox', { name: 'Invoice source' })).toBeNull();
  expect(screen.getByText('Page 1 of 2')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Next' }));
  expect(screen.getByText('Page 2 of 2')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'More filters' }));
  await user.selectOptions(screen.getByLabelText('Invoice source'), 'IMPORTED');
  expect(screen.getByText('Page 1 of 1')).toBeInTheDocument();
  expect(screen.getAllByText('Imported')).toHaveLength(3); // source option plus two rows
  await user.selectOptions(
    screen.getByLabelText('Invoice status'),
    'Partially paid',
  );
  expect(
    screen.getByRole('button', { name: 'Open invoice SYN-2' }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: 'Open invoice SYN-1' }),
  ).not.toBeInTheDocument();
  await user.selectOptions(screen.getByLabelText('Invoice status'), 'ALL');
  await user.selectOptions(screen.getByLabelText('Invoice source'), 'ALL');
  expect(screen.queryByLabelText('Invoice to date')).toBeNull();
  await user.selectOptions(
    screen.getByLabelText('Invoice date range'),
    'Choose dates',
  );
  fireEvent.change(screen.getByLabelText('Invoice to date'), {
    target: { value: '2024-12-31' },
  });
  expect(
    screen.getByText('2 matching / 28 saved invoices'),
  ).toBeInTheDocument();
  await user.selectOptions(screen.getByLabelText('Sort by'), 'NUMBER_ASC');
  const rows = tableRows();
  expect(rows[1]).toHaveTextContent('SYN-1');
  await user.type(screen.getByLabelText('Search invoices'), 'SYN-2');
  await user.click(screen.getByRole('button', { name: 'Open invoice SYN-2' }));
  expect(open).toHaveBeenCalledWith('invoice-1');
  fireEvent.change(screen.getByLabelText('Invoice from date'), {
    target: { value: '2025-01-01' },
  });
  expect(
    screen.getByText('No invoices match these filters.'),
  ).toBeInTheDocument();
  expect(screen.getByRole('alert')).toHaveTextContent(
    'Choose a From date on or before the To date.',
  );
  await user.click(screen.getByRole('button', { name: 'Clear filters' }));
  expect(
    screen.getByText('28 matching / 28 saved invoices'),
  ).toBeInTheDocument();
});

it('numbers the sorted and filtered rows continuously across pages', async () => {
  const user = userEvent.setup();
  const invoices: InvoiceSummary[] = Array.from({ length: 27 }, (_, index) => ({
    ...record,
    id: `ordinal-${index}`,
    invoiceNumber: `SYN-${100 + index}`,
    invoiceDate: `2026-10-${String(index + 1).padStart(2, '0')}`,
    imported: index < 2,
  }));
  function Register() {
    const [search, setSearch] = useState('');
    return (
      <SalesRegister
        invoices={invoices}
        search={search}
        onSearch={setSearch}
        onNewSale={vi.fn()}
        onOpenInvoice={vi.fn()}
      />
    );
  }
  render(<Register />);
  const table = screen.getByRole('table');
  const rows = () => tableRows(table).slice(1);
  function expectRow(row: HTMLElement, ordinal: number, number: string) {
    expect(within(row).getAllByRole('cell')[0]).toHaveTextContent(
      new RegExp(`^${ordinal}$`),
    );
    expect(
      within(row).getByRole('button', { name: `Open invoice ${number}` }),
    ).toBeInTheDocument();
  }
  const ordinalHeader = screen.getByRole('columnheader', { name: 'Sr. No.' });
  expect(within(table).getAllByRole('columnheader')[0]).toBe(ordinalHeader);
  expect(ordinalHeader).toHaveAttribute('scope', 'col');
  expect(ordinalHeader).not.toHaveAttribute('aria-sort');
  expect(within(ordinalHeader).queryByRole('button')).toBeNull();
  expectRow(rows()[0], 1, 'SYN-126');
  await user.click(screen.getByRole('button', { name: 'Next' }));
  expect(rows()).toHaveLength(2);
  expectRow(rows()[0], 26, 'SYN-101');
  expectRow(rows()[1], 27, 'SYN-100');

  await user.click(screen.getByRole('button', { name: 'Sort by Invoice' }));
  expect(screen.getByText('Page 1 of 2')).toBeInTheDocument();
  expectRow(rows()[0], 1, 'SYN-100');
  await user.click(screen.getByRole('button', { name: 'Next' }));
  expectRow(rows()[0], 26, 'SYN-125');
  await user.click(screen.getByRole('button', { name: 'More filters' }));
  await user.selectOptions(screen.getByLabelText('Sort by'), 'DATE_DESC');
  expect(screen.getByText('Page 1 of 2')).toBeInTheDocument();
  expectRow(rows()[0], 1, 'SYN-126');
  await user.click(screen.getByRole('button', { name: 'Next' }));
  await user.selectOptions(screen.getByLabelText('Invoice source'), 'IMPORTED');
  expect(screen.getByText('Page 1 of 1')).toBeInTheDocument();
  expectRow(rows()[0], 1, 'SYN-101');
  expectRow(rows()[1], 2, 'SYN-100');
  await user.selectOptions(screen.getByLabelText('Invoice source'), 'ALL');
  await user.click(screen.getByRole('button', { name: 'Next' }));
  await user.type(screen.getByLabelText('Search invoices'), 'SYN-100');
  expect(rows()).toHaveLength(1);
  expectRow(rows()[0], 1, 'SYN-100');
});

it('offers the existing creation flow when no invoices are saved', async () => {
  const user = userEvent.setup();
  const create = vi.fn();
  render(
    <SalesRegister
      invoices={[]}
      search=""
      onSearch={vi.fn()}
      onNewSale={create}
      onOpenInvoice={vi.fn()}
    />,
  );
  expect(screen.getByText('Your first sale starts here')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Create New Sale' }));
  expect(create).toHaveBeenCalledOnce();
  expect(
    screen.queryByText('No invoices match these filters.'),
  ).not.toBeInTheDocument();
});

it('sorts paise exactly, toggles headers and preserves input records', async () => {
  const user = userEvent.setup();
  const invoices: InvoiceSummary[] = [
    {
      ...record,
      imported: false,
      id: 'large',
      invoiceNumber: 'SYN-2',
      totalPaise: '9007199254740993',
      balancePaise: '9007199254740993',
    },
    {
      ...record,
      imported: false,
      id: 'smaller',
      invoiceNumber: 'SYN-1',
      totalPaise: '9007199254740992',
      balancePaise: '9007199254740992',
    },
  ];
  Object.freeze(invoices);
  const open = vi.fn();
  render(
    <SalesRegister
      invoices={invoices}
      search=""
      onSearch={vi.fn()}
      onNewSale={vi.fn()}
      onOpenInvoice={open}
    />,
  );
  await user.click(screen.getByRole('button', { name: 'Sort by Total' }));
  expect(screen.getByRole('columnheader', { name: /Total/ })).toHaveAttribute(
    'aria-sort',
    'ascending',
  );
  expect(tableRows()[1]).toHaveTextContent('SYN-1');
  await user.click(screen.getByRole('button', { name: 'Sort by Total' }));
  expect(tableRows()[1]).toHaveTextContent('SYN-2');
  expect(invoices[0].id).toBe('large');
  await user.click(screen.getByRole('button', { name: 'Sort by Due' }));
  expect(screen.getByRole('columnheader', { name: /Due/ })).toHaveAttribute(
    'aria-sort',
    'ascending',
  );
  expect(tableRows()[1]).toHaveTextContent('SYN-1');
  const actions = screen.getByRole('button', {
    name: 'Invoice actions for SYN-2',
  });
  await user.click(actions);
  expect(screen.getByRole('menuitem', { name: 'Open invoice' })).toHaveFocus();
  await user.keyboard('{Escape}');
  expect(actions).toHaveFocus();
  await user.keyboard('{Enter}{Enter}');
  expect(open).toHaveBeenCalledWith('large');
});

it.each(['STANDARD', 'DETAILED'] as const)(
  'applies, dismisses and resets column visibility in the %s preset',
  async (columns) => {
    const user = userEvent.setup();
    render(
      <SalesRegister
        invoices={[
          {
            ...record,
            invoiceDate: '2026-10-18',
            status: 'CANCELLED',
            balancePaise: '0',
            imported: true,
          },
        ]}
        columns={columns}
        search=""
        onSearch={vi.fn()}
        onNewSale={vi.fn()}
        onOpenInvoice={vi.fn()}
      />,
    );
    expect(screen.getByRole('columnheader', { name: /Date/ })).toHaveAttribute(
      'aria-sort',
      'descending',
    );
    expect(
      screen.getByRole('cell', { name: '18/10/2026' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', {
        name: `Open invoice ${record.invoiceNumber}`,
      }),
    ).toHaveTextContent(record.invoiceNumber);
    const receivedInitiallyShown = columns === 'DETAILED';
    expect(
      screen.queryByRole('columnheader', { name: /Received/ }) !== null,
    ).toBe(receivedInitiallyShown);
    expect(
      screen.getByText('Cancelled', { selector: '.status-label--off' }),
    ).toBeInTheDocument();
    expect(screen.getByText('No amount due')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'More filters' }));
    await user.click(screen.getByRole('button', { name: 'Columns' }));
    const menu = within(screen.getByRole('menu', { name: 'Columns' }));
    expect(menu.getAllByRole('menuitemcheckbox')).toHaveLength(7);
    const date = menu.getByRole('menuitemcheckbox', { name: 'Invoice date' });
    const received = menu.getByRole('menuitemcheckbox', { name: 'Received' });
    const receivedHeader = () =>
      screen.queryByRole('columnheader', { name: 'Received' });
    expect(received).toHaveAttribute(
      'aria-checked',
      String(receivedInitiallyShown),
    );
    await user.click(received);
    await user.click(date);
    expect(Boolean(receivedHeader())).toBe(receivedInitiallyShown);
    expect(screen.getByRole('cell', { name: '18/10/2026' })).toBeVisible();
    await user.keyboard('{Escape}');
    const trigger = screen.getByRole('button', { name: 'Columns' });
    expect(trigger).toHaveFocus();
    await user.keyboard('{Enter}');
    const reopened = within(screen.getByRole('menu', { name: 'Columns' }));
    expect(
      reopened.getByRole('menuitemcheckbox', { name: 'Invoice date' }),
    ).toHaveAttribute('aria-checked', 'true');
    await user.click(
      reopened.getByRole('menuitemcheckbox', { name: 'Invoice date' }),
    );
    await user.click(
      reopened.getByRole('menuitemcheckbox', { name: 'Received' }),
    );
    await user.click(reopened.getByRole('menuitem', { name: 'Apply' }));
    expect(trigger).toHaveFocus();
    expect(Boolean(receivedHeader())).toBe(!receivedInitiallyShown);
    // Its total never leaves the screen: in the Total row or above the table.
    expect(screen.queryAllByText(/^Total received ₹/)).toHaveLength(
      receivedInitiallyShown ? 1 : 0,
    );
    expect(screen.queryByRole('columnheader', { name: 'Date' })).toBeNull();
    expect(screen.getByRole('columnheader', { name: 'Invoice' })).toBeVisible();
    expect(screen.getByRole('columnheader', { name: 'Actions' })).toBeVisible();
    await user.keyboard('{Enter}');
    await user.click(screen.getByRole('menuitem', { name: 'Reset columns' }));
    expect(screen.queryByRole('columnheader', { name: 'Date' })).toBeNull();
    await user.click(screen.getByRole('menuitem', { name: 'Apply' }));
    expect(Boolean(receivedHeader())).toBe(receivedInitiallyShown);
    expect(screen.getByRole('cell', { name: '18/10/2026' })).toBeVisible();
    await user.selectOptions(screen.getByLabelText('Row height'), 'COMPACT');
    expect(screen.getByRole('table').closest('.bill-list')).toHaveAttribute(
      'data-table-density',
      'COMPACT',
    );
  },
);

it('keeps authoritative imported cash and due amounts distinct from non-cash settlement', async () => {
  const user = userEvent.setup();
  const open = vi.fn();
  render(
    <SalesRegister
      invoices={[
        {
          ...record,
          imported: true,
          totalPaise: '10000',
          receivedPaise: '2500',
          balancePaise: '6500',
        },
      ]}
      search=""
      onSearch={vi.fn()}
      onNewSale={vi.fn()}
      onOpenInvoice={open}
    />,
  );
  expect(screen.getByLabelText('Search invoices')).toHaveFocus();
  const row = tableRows()[1];
  expect(within(row).getByText('Imported')).toBeVisible();
  expect(within(row).getByText('Partially paid')).toBeVisible();
  expect(within(row).getByText('₹25.00')).toBeVisible();
  expect(within(row).getByText('₹65.00')).toBeVisible();
  expect(screen.queryByText('₹35.00')).not.toBeInTheDocument();
  // Owner decision #47: every register has Export CSV and Print.
  expect(screen.getByRole('button', { name: /Export CSV/ })).toBeEnabled();
  await user.click(
    screen.getByRole('button', {
      name: `Invoice actions for ${record.invoiceNumber}`,
    }),
  );
  await user.click(screen.getByRole('menuitem', { name: 'Open invoice' }));
  expect(open).toHaveBeenCalledWith(record.id);
});

it('filters all payment states and finds the displayed short partial-payment label', async () => {
  const user = userEvent.setup();
  const invoices: InvoiceSummary[] = [
    {
      ...record,
      id: 'paid',
      imported: false,
      invoiceNumber: 'PAID-1',
      receivedPaise: '10500',
      balancePaise: '0',
    },
    {
      ...record,
      id: 'part',
      imported: false,
      invoiceNumber: 'PART-1',
      receivedPaise: '5000',
      balancePaise: '5500',
    },
    { ...record, imported: false, id: 'due', invoiceNumber: 'DUE-1' },
    {
      ...record,
      id: 'cancelled',
      imported: false,
      invoiceNumber: 'CANCELLED-1',
      status: 'CANCELLED',
      balancePaise: '0',
    },
  ];
  function Register() {
    const [search, setSearch] = useState('');
    return (
      <SalesRegister
        invoices={invoices}
        search={search}
        onSearch={setSearch}
        onNewSale={vi.fn()}
        onOpenInvoice={vi.fn()}
      />
    );
  }
  render(<Register />);
  await user.click(screen.getByRole('button', { name: 'More filters' }));
  for (const [status, number] of [
    ['Paid', 'PAID-1'],
    ['Partially paid', 'PART-1'],
    ['Unpaid', 'DUE-1'],
    ['Cancelled', 'CANCELLED-1'],
  ]) {
    await user.selectOptions(screen.getByLabelText('Invoice status'), status);
    const rows = tableRows();
    expect(rows).toHaveLength(2);
    expect(rows[1]).toHaveTextContent(number);
  }
  await user.selectOptions(screen.getByLabelText('Invoice status'), 'ALL');
  await user.selectOptions(screen.getByLabelText('Invoice status'), 'DUE');
  expect(tableRows()).toHaveLength(3);
  expect(
    screen.queryByRole('button', { name: 'Open invoice CANCELLED-1' }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: 'Open invoice PAID-1' }),
  ).toBeNull();
  await user.selectOptions(screen.getByLabelText('Invoice status'), 'ALL');
  await user.type(screen.getByLabelText('Search invoices'), 'Part paid');
  expect(
    within(screen.getByLabelText('Invoice status'))
      .getAllByRole('option')
      .map((option) => option.textContent),
  ).toEqual([
    'All statuses (1)',
    'Due (1)',
    'Paid (0)',
    'Partially paid (1)',
    'Unpaid (0)',
    'Cancelled (0)',
  ]);
  expect(tableRows()).toHaveLength(2);
  expect(
    screen.getByRole('button', { name: 'Open invoice PART-1' }),
  ).toBeInTheDocument();
});

it.each([
  {
    instant: '2026-12-31T18:31:00Z',
    today: '2027-01-01',
    yesterday: '2026-12-31',
    monthStart: '2027-01-01',
    future: '2027-01-02',
  },
  {
    instant: '2024-02-29T18:31:00Z',
    today: '2024-03-01',
    yesterday: '2024-02-29',
    monthStart: '2024-03-01',
    future: '2024-03-02',
  },
  {
    instant: '2026-10-14T18:31:00Z',
    today: '2026-10-15',
    yesterday: '2026-10-14',
    monthStart: '2026-10-01',
    future: '2026-10-16',
  },
])('uses Indian business dates for quick ranges at $today', async (dates) => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(dates.instant));
  try {
    const user = userEvent.setup();
    const invoices: InvoiceSummary[] = [
      ...new Set([
        dates.today,
        dates.yesterday,
        dates.monthStart,
        dates.future,
      ]),
    ].map((date) => ({
      ...record,
      imported: false,
      id: date,
      invoiceNumber: `SYN-${date}`,
      invoiceDate: date,
    }));
    render(
      <SalesRegister
        invoices={invoices}
        search=""
        onSearch={vi.fn()}
        onNewSale={vi.fn()}
        onOpenInvoice={vi.fn()}
      />,
    );
    for (const [label, from, to] of [
      ['Today', dates.today, dates.today],
      ['Yesterday', dates.yesterday, dates.yesterday],
      ['This month', dates.monthStart, dates.today],
    ]) {
      const range = screen.getByRole('combobox', {
        name: 'Invoice date range',
      });
      await user.selectOptions(range, label);
      expect(range).toHaveValue(label);
      const expected = invoices.filter(
        (invoice) => invoice.invoiceDate >= from && invoice.invoiceDate <= to,
      );
      expect(tableRows()).toHaveLength(expected.length + 1);
      for (const invoice of expected)
        expect(
          screen.getByRole('button', {
            name: `Open invoice ${invoice.invoiceNumber}`,
          }),
        ).toBeVisible();
      expect(
        screen.queryByRole('button', {
          name: `Open invoice SYN-${dates.future}`,
        }),
      ).toBeNull();
    }
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Invoice date range' }),
      'Custom dates',
    );
    expect(screen.getByLabelText('Invoice from date')).toHaveValue(
      displayDate(dates.monthStart),
    );
    expect(screen.getByLabelText('Invoice to date')).toHaveValue(
      displayDate(dates.today),
    );
  } finally {
    vi.useRealTimers();
  }
});

it('totals all matching active invoices before pagination with exact cash and net due', async () => {
  const user = userEvent.setup();
  const invoices: InvoiceSummary[] = [
    ...Array.from({ length: 25 }, (_, index) => ({
      ...record,
      id: `desktop-${index}`,
      invoiceNumber: `DESKTOP-${index}`,
      imported: false,
      totalPaise: '10000',
      receivedPaise: '2500',
      balancePaise: '6500',
    })),
    {
      ...record,
      id: 'imported',
      invoiceNumber: 'IMPORTED-1',
      imported: true,
      totalPaise: '9007199254740993',
      receivedPaise: '2500',
      balancePaise: '9007199254737493',
    },
    {
      ...record,
      id: 'cancelled',
      invoiceNumber: 'CANCELLED-1',
      imported: true,
      status: 'CANCELLED',
      totalPaise: '9223372036854775807',
      receivedPaise: '5000',
      balancePaise: '0',
    },
  ];
  render(
    <SalesRegister
      invoices={invoices}
      search=""
      onSearch={vi.fn()}
      onNewSale={vi.fn()}
      onOpenInvoice={vi.fn()}
    />,
  );
  // One Total row; it counts every page and leaves cancelled invoices out.
  const totals = within(
    screen.getByRole('table').querySelector('tfoot') as HTMLElement,
  );
  expect(totals.getByText('Total (26)')).toBeVisible();
  expect(totals.getByText('₹9,00,71,99,25,49,909.93')).toBeVisible();
  expect(totals.getByText('₹650.00')).toBeVisible();
  expect(totals.getByText('₹9,00,71,99,25,48,999.93')).toBeVisible();
  expect(tableRows()).toHaveLength(26);
  await user.click(screen.getByRole('button', { name: 'Next' }));
  expect(tableRows()).toHaveLength(3);
  expect(totals.getByText('₹650.00')).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'More filters' }));
  await user.selectOptions(screen.getByLabelText('Invoice source'), 'IMPORTED');
  expect(totals.getByText('Total (1)')).toBeVisible();
  expect(totals.getByText('₹25.00')).toBeVisible();
  expect(totals.queryByText('₹35.00')).toBeNull();
  expect(totals.queryByText('₹650.00')).toBeNull();
  await user.selectOptions(
    screen.getByLabelText('Invoice status'),
    'Cancelled',
  );
  expect(totals.getByText('Total (0)')).toBeVisible();
  expect(totals.getAllByText('₹0.00')).toHaveLength(3);
});

it('resizes by keyboard and buttons, clamps widths, and persists reset defaults', async () => {
  const user = userEvent.setup();
  const api = widthPreferences();
  renderWidths(api);
  const party = await readyHandle();
  expect(party).toHaveAttribute('aria-valuenow', '196');
  party.focus();
  await user.keyboard('{ArrowRight}');
  expect(party).toHaveAttribute('aria-valuenow', '212');
  await user.keyboard('{End}');
  expect(party).toHaveAttribute('aria-valuenow', '1600');
  await user.keyboard('{ArrowRight}');
  expect(party).toHaveAttribute('aria-valuenow', '1600');
  await user.keyboard('{Home}{ArrowLeft}');
  expect(party).toHaveAttribute('aria-valuenow', '140');
  expect(screen.getByRole('columnheader', { name: 'Date' })).toHaveAttribute(
    'aria-sort',
    'descending',
  );
  await user.click(screen.getByRole('button', { name: 'More filters' }));
  expect(
    screen.getByRole('button', { name: 'Decrease Party column width' }),
  ).toBeDisabled();
  await user.click(
    screen.getByRole('button', { name: 'Increase Party column width' }),
  );
  expect(party).toHaveAttribute('aria-valuenow', '156');
  await waitFor(() =>
    expect(screen.getByText('Column widths saved.')).toBeInTheDocument(),
  );
  expect((await api.getPreferences()).salesColumnWidths?.party).toBe(156);
  await user.click(screen.getByRole('button', { name: 'Reset column widths' }));
  expect(party).toHaveAttribute('aria-valuenow', '196');
  await waitFor(() =>
    expect(screen.getByText('Column widths saved.')).toBeInTheDocument(),
  );
  expect((await api.getPreferences()).salesColumnWidths).toEqual({});
});

it('drags captured pointers without sorting and rolls back cancelled gestures', async () => {
  class SyntheticPointerEvent extends MouseEvent {
    readonly pointerId: number;
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 1;
    }
  }
  vi.stubGlobal('PointerEvent', SyntheticPointerEvent);
  try {
    const api = widthPreferences();
    renderWidths(api);
    const party = await readyHandle();
    Object.assign(party, {
      setPointerCapture: vi.fn(),
      hasPointerCapture: () => true,
      releasePointerCapture: vi.fn(),
    });
    fireEvent.pointerDown(party, { pointerId: 1, button: 0, clientX: 300 });
    fireEvent.pointerMove(party, { pointerId: 2, clientX: 1000 });
    expect(party).toHaveAttribute('aria-valuenow', '196');
    fireEvent.pointerMove(party, { pointerId: 1, clientX: 380 });
    expect(party).toHaveAttribute('aria-valuenow', '276');
    expect(api.savePreferences).not.toHaveBeenCalled();
    fireEvent.pointerUp(party, { pointerId: 1, clientX: 380 });
    await waitFor(() => expect(api.savePreferences).toHaveBeenCalledOnce());
    expect((await api.getPreferences()).salesColumnWidths?.party).toBe(276);
    expect(screen.getByRole('columnheader', { name: 'Party' })).toHaveAttribute(
      'aria-sort',
      'none',
    );
    fireEvent.pointerDown(party, { pointerId: 3, button: 0, clientX: 380 });
    fireEvent.pointerMove(party, { pointerId: 3, clientX: -1000 });
    expect(party).toHaveAttribute('aria-valuenow', '140');
    fireEvent.pointerCancel(party, { pointerId: 3 });
    expect(party).toHaveAttribute('aria-valuenow', '276');
    expect(api.savePreferences).toHaveBeenCalledOnce();
    fireEvent.pointerDown(party, { pointerId: 4, button: 0, clientX: 380 });
    fireEvent.pointerMove(party, { pointerId: 4, clientX: 10000 });
    expect(party).toHaveAttribute('aria-valuenow', '1600');
    fireEvent.keyDown(party, { key: 'Escape' });
    expect(party).toHaveAttribute('aria-valuenow', '276');
  } finally {
    vi.unstubAllGlobals();
  }
});

it('fills the box: Party takes the room until the owner sets its width', async () => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(2000);
  try {
    const api = widthPreferences();
    renderWidths(api);
    const party = await readyHandle();
    const all = () =>
      screen
        .getAllByRole('separator')
        .reduce((sum, h) => sum + Number(h.getAttribute('aria-valuenow')), 0);
    expect(all()).toBe(2000);
    const start = Number(party.getAttribute('aria-valuenow'));
    expect(start).toBeGreaterThan(196);
    // Another column: only its own width is saved, Party gives the room.
    const date = screen.getByRole('separator', { name: 'Resize Date column' });
    fireEvent.keyDown(date, { key: 'ArrowRight' });
    expect(all()).toBe(2000);
    expect(party).toHaveAttribute('aria-valuenow', String(start - 16));
    await waitFor(() => expect(api.savePreferences).toHaveBeenCalled());
    expect(
      Object.keys((await api.getPreferences()).salesColumnWidths ?? {}),
    ).toEqual(['date']);
    // Party itself: a column on its right takes the room.
    fireEvent.keyDown(party, { key: 'Home' });
    expect(party).toHaveAttribute('aria-valuenow', '140');
    expect(all()).toBe(2000);
    // A press on the line of the wide column without a move changes nothing.
    const wide = screen.getByRole('separator', {
      name: 'Resize Status column',
    });
    const saves = vi.mocked(api.savePreferences).mock.calls.length;
    const before = wide.getAttribute('aria-valuenow')!;
    Object.assign(wide, {
      setPointerCapture: vi.fn(),
      hasPointerCapture: () => false,
    });
    fireEvent.pointerDown(wide, { pointerId: 1, button: 0, clientX: 300 });
    fireEvent.pointerUp(wide, { pointerId: 1, clientX: 300 });
    expect(wide).toHaveAttribute('aria-valuenow', before);
    expect(api.savePreferences).toHaveBeenCalledTimes(saves);
    // Esc in the middle of a move brings the same widths back.
    fireEvent.pointerDown(wide, { pointerId: 2, button: 0, clientX: 300 });
    fireEvent.pointerMove(wide, { pointerId: 2, clientX: 200 });
    expect(wide).not.toHaveAttribute('aria-valuenow', before);
    fireEvent.keyDown(wide, { key: 'Escape' });
    expect(wide).toHaveAttribute('aria-valuenow', before);
  } finally {
    vi.restoreAllMocks();
  }
});

it('loads native widths on remount and leaves hidden Received widths intact', async () => {
  const user = userEvent.setup();
  const api = widthPreferences({
    density: 'COMPACT',
    salesColumns: 'STANDARD',
    entryColumns: 'DETAILS',
    salesColumnWidths: { party: 350, received: 280 },
  });
  const view = renderWidths(api);
  const party = await readyHandle();
  expect(party).toHaveAttribute('aria-valuenow', '350');
  fireEvent.keyDown(party, { key: 'ArrowRight' });
  // Navigate immediately, before the queued native save resolves.
  view.unmount();
  renderWidths(api);
  expect(await readyHandle()).toHaveAttribute('aria-valuenow', '366');
  expect((await api.getPreferences()).salesColumnWidths?.received).toBe(280);
  expect(await api.getPreferences()).toMatchObject({
    density: 'COMPACT',
    entryColumns: 'DETAILS',
  });
  await user.click(screen.getByRole('button', { name: 'More filters' }));
  await user.click(screen.getByRole('button', { name: 'Columns' }));
  await user.click(screen.getByRole('menuitemcheckbox', { name: 'Received' }));
  await user.click(screen.getByRole('menuitem', { name: 'Apply' }));
  expect(
    screen.queryByRole('separator', { name: 'Resize Received column' }),
  ).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Columns' }));
  await user.click(screen.getByRole('menuitemcheckbox', { name: 'Received' }));
  await user.click(screen.getByRole('menuitem', { name: 'Apply' }));
  expect(
    screen.getByRole('separator', { name: 'Resize Received column' }),
  ).toHaveAttribute('aria-valuenow', '280');
});

it('retains unsaved widths on failure and retries the current choice', async () => {
  const user = userEvent.setup();
  const api = widthPreferences();
  const save = vi.spyOn(api, 'savePreferences');
  save.mockRejectedValueOnce(new Error('Synthetic disk busy'));
  renderWidths(api);
  const party = await readyHandle();
  fireEvent.keyDown(party, { key: 'ArrowRight' });
  await waitFor(() =>
    expect(screen.getByText(/Column widths are not saved/)).toHaveTextContent(
      'Synthetic disk busy',
    ),
  );
  expect(party).toHaveAttribute('aria-valuenow', '212');
  await user.click(screen.getByRole('button', { name: 'Retry column widths' }));
  await waitFor(() =>
    expect(screen.getByText('Column widths saved.')).toBeInTheDocument(),
  );
  expect((await api.getPreferences()).salesColumnWidths?.party).toBe(212);
});

it('retries a failed preference load before enabling resize controls', async () => {
  const user = userEvent.setup();
  const api = widthPreferences({
    density: 'COMFORTABLE',
    salesColumns: 'STANDARD',
    salesColumnWidths: { party: 400 },
  });
  vi.spyOn(api, 'getPreferences').mockRejectedValueOnce(
    new Error('Synthetic unavailable'),
  );
  renderWidths(api);
  await waitFor(() =>
    expect(
      screen.getByText(/Column widths could not be loaded/),
    ).toBeInTheDocument(),
  );
  await user.click(screen.getByRole('button', { name: 'More filters' }));
  expect(
    screen.getByRole('button', { name: 'Reset column widths' }),
  ).toBeDisabled();
  expect(api.savePreferences).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Retry column widths' }));
  expect(await readyHandle()).toHaveAttribute('aria-valuenow', '400');
});

it('keeps full large money values, Date, row ordinal and actions when narrowed', async () => {
  const api = widthPreferences({
    density: 'COMFORTABLE',
    salesColumns: 'STANDARD',
    salesColumnWidths: { total: 160, due: 160, actions: 1 },
  });
  renderWidths(api, [
    {
      ...summaryRecord,
      totalPaise: '9223372036854775807',
      balancePaise: '9223372036854775807',
    },
  ]);
  const total = await readyHandle('Total');
  fireEvent.keyDown(total, { key: 'Home' });
  await waitFor(() =>
    expect(screen.getByText('Column widths saved.')).toBeInTheDocument(),
  );
  expect(Number(total.getAttribute('aria-valuenow'))).toBeGreaterThan(250);
  expect(
    screen.getByRole('columnheader', { name: 'Date' }),
  ).toBeInTheDocument();
  const row = tableRows()[1];
  expect(within(row).getAllByText('₹92,23,37,20,36,85,47,758.07')).toHaveLength(
    2,
  );
  expect(within(row).getAllByRole('cell')[0]).toHaveTextContent(/^1$/);
  expect(
    within(row).getByRole('button', { name: /Invoice actions/ }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole('separator', { name: 'Resize Actions column' }),
  ).toHaveAttribute('aria-valuenow', '64');
  expect(
    screen.getByRole('region', { name: /scroll horizontally/ }),
  ).toHaveAttribute('tabindex', '0');
});

it('offers Quick Payment only on active due invoices and passes the exact invoice ID', async () => {
  const user = userEvent.setup();
  const onQuickPayInvoice = vi.fn();
  const invoices: InvoiceSummary[] = [
    {
      ...summaryRecord,
      id: 'due-1',
      invoiceNumber: 'DUE-1',
      balancePaise: '10500',
    },
    {
      ...summaryRecord,
      id: 'partial',
      invoiceNumber: 'PART-1',
      receivedPaise: '5000',
      balancePaise: '5500',
    },
    {
      ...summaryRecord,
      id: 'paid-1',
      invoiceNumber: 'PAID-1',
      balancePaise: '0',
    },
    {
      ...summaryRecord,
      id: 'cancelled-1',
      invoiceNumber: 'CANCEL-1',
      status: 'CANCELLED',
      balancePaise: '10500',
    },
  ];
  render(
    <SalesRegister
      invoices={invoices}
      search=""
      onSearch={vi.fn()}
      onNewSale={vi.fn()}
      onOpenInvoice={vi.fn()}
      onQuickPayInvoice={onQuickPayInvoice}
    />,
  );
  async function openActions(number: string) {
    await user.click(
      screen.getByRole('button', { name: `Invoice actions for ${number}` }),
    );
    return within(
      screen.getByRole('menu', { name: `Invoice actions for ${number}` }),
    );
  }
  await user.click(
    (await openActions('DUE-1')).getByRole('menuitem', {
      name: 'Receive payment',
    }),
  );
  expect(onQuickPayInvoice).toHaveBeenCalledWith('due-1');
  await user.click(
    (await openActions('PART-1')).getByRole('menuitem', {
      name: 'Receive payment',
    }),
  );
  expect(onQuickPayInvoice).toHaveBeenCalledWith('partial');
  expect(
    (await openActions('PAID-1')).queryByRole('menuitem', {
      name: 'Receive payment',
    }),
  ).toBeNull();
  await user.keyboard('{Escape}');
  expect(
    (await openActions('CANCEL-1')).queryByRole('menuitem', {
      name: 'Receive payment',
    }),
  ).toBeNull();
  expect(onQuickPayInvoice).toHaveBeenCalledTimes(2);
});

function blobText(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob);
  });
}

function registerInvoices(count: number): InvoiceSummary[] {
  return Array.from({ length: count }, (_, index) => ({
    ...record,
    id: `reg-${index}`,
    invoiceNumber: `REG-${String(index + 1).padStart(2, '0')}`,
    invoiceDate: '2026-12-01',
    status: 'ISSUED' as const,
    imported: false,
    totalPaise: '10000',
    receivedPaise: '2500',
    balancePaise: '7500',
  }));
}

function renderRegister(invoices: InvoiceSummary[], onOpenInvoice = vi.fn()) {
  render(
    <SalesRegister
      invoices={invoices}
      search=""
      onSearch={vi.fn()}
      onNewSale={vi.fn()}
      onOpenInvoice={onOpenInvoice}
    />,
  );
  return onOpenInvoice;
}

it('shows a total row for all matching active invoices, not only the page', () => {
  const invoices = [
    ...registerInvoices(30),
    {
      ...registerInvoices(1)[0],
      id: 'cancelled',
      invoiceNumber: 'CANCELLED-9',
      status: 'CANCELLED' as const,
      totalPaise: '99900',
      balancePaise: '0',
    },
  ];
  renderRegister(invoices);
  const footer = screen
    .getByRole('table')
    .querySelector('tfoot tr') as HTMLElement;
  expect(footer).toHaveTextContent('Total (30)');
  expect(within(footer).getByText('₹3,000.00')).toBeVisible();
  expect(within(footer).getByText('₹750.00')).toBeVisible();
  expect(within(footer).getByText('₹2,250.00')).toBeVisible();
  expect(tableRows()).toHaveLength(26);
});

it('moves between invoices with the keyboard and opens with Enter', async () => {
  const user = userEvent.setup();
  const open = renderRegister(registerInvoices(3));
  const search = screen.getByLabelText('Search invoices');
  expect(search).toHaveFocus();
  await user.keyboard('{ArrowDown}');
  const first = screen.getByRole('button', { name: 'Open invoice REG-01' });
  expect(first).toHaveFocus();
  await user.keyboard('{ArrowDown}');
  expect(
    screen.getByRole('button', { name: 'Open invoice REG-02' }),
  ).toHaveFocus();
  await user.keyboard('{End}');
  expect(
    screen.getByRole('button', { name: 'Open invoice REG-03' }),
  ).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(open).toHaveBeenCalledWith('reg-2');
  await user.keyboard('{Home}');
  expect(first).toHaveFocus();
  await user.keyboard('{ArrowUp}');
  expect(search).toHaveFocus();
  await user.keyboard('{ArrowDown}{Escape}');
  expect(search).toHaveFocus();
});

it('clears the search with Esc and keeps the focus in it', async () => {
  const user = userEvent.setup();
  const onSearch = vi.fn();
  render(
    <SalesRegister
      invoices={registerInvoices(1)}
      search="REG"
      onSearch={onSearch}
      onNewSale={vi.fn()}
      onOpenInvoice={vi.fn()}
    />,
  );
  await user.keyboard('{Escape}');
  expect(onSearch).toHaveBeenCalledWith('');
  expect(screen.getByLabelText('Search invoices')).toHaveFocus();
});

it('exports every matching invoice and the total row as CSV', async () => {
  const user = userEvent.setup();
  const blobs: Blob[] = [];
  // jsdom has no object URLs. The download revokes its URL 1 s later, after
  // this test ends, so the no-op revoke stays in place.
  const createObjectURL = URL.createObjectURL;
  URL.createObjectURL = (blob: Blob) => {
    blobs.push(blob);
    return 'blob:register';
  };
  URL.revokeObjectURL = () => undefined;
  const click = vi
    .spyOn(HTMLAnchorElement.prototype, 'click')
    .mockImplementation(() => undefined);
  try {
    renderRegister(registerInvoices(27));
    await user.click(screen.getByRole('button', { name: /Export CSV/ }));
    expect(blobs).toHaveLength(1);
    const lines = (await blobText(blobs[0]))
      .replace(/^\uFEFF/, '')
      .split('\r\n');
    expect(lines).toHaveLength(29);
    expect(lines[0]).toBe(
      '"Sr. No.","Invoice","Date","Party","Total","Received","Due","Status","Source"',
    );
    expect(lines[1]).toBe(
      '"1","REG-01","01/12/2026","' +
        record.partyName +
        '","100.00","25.00","75.00","Partially paid","Desktop"',
    );
    for (let index = 1; index <= 27; index += 1)
      expect(lines.join('\n')).toContain(
        `"REG-${String(index).padStart(2, '0')}"`,
      );
    expect(lines[28]).toBe(
      '"Total (27 active)","","","","2700.00","675.00","2025.00","",""',
    );
  } finally {
    URL.createObjectURL = createObjectURL;
    click.mockRestore();
  }
});

it('prints every matching invoice, then returns to one page', async () => {
  const user = userEvent.setup();
  let printedRows = 0;
  const print = vi.spyOn(window, 'print').mockImplementation(() => {
    printedRows = tableRows().length - 1;
  });
  try {
    renderRegister(registerInvoices(30));
    expect(tableRows()).toHaveLength(26);
    await user.click(screen.getByRole('button', { name: /Print/ }));
    await waitFor(() => expect(print).toHaveBeenCalledOnce());
    expect(printedRows).toBe(30);
    await waitFor(() => expect(tableRows()).toHaveLength(26));
  } finally {
    print.mockRestore();
  }
});

it('prints one invoice from its row print icon', async () => {
  const user = userEvent.setup();
  const onInvoiceAction = vi.fn();
  const [first] = registerInvoices(1);
  render(
    <SalesRegister
      invoices={[first]}
      search=""
      onSearch={vi.fn()}
      onNewSale={vi.fn()}
      onOpenInvoice={vi.fn()}
      onInvoiceAction={onInvoiceAction}
    />,
  );
  await user.click(
    screen.getByRole('button', { name: `Print ${first.invoiceNumber}` }),
  );
  expect(onInvoiceAction).toHaveBeenCalledWith(first.id, 'print');
});

function filterInvoices(): InvoiceSummary[] {
  const [base] = registerInvoices(1);
  return [
    {
      ...base,
      id: 'f1',
      invoiceNumber: 'F-1',
      partyName: 'Asha Stores',
      totalPaise: '50000',
      receivedPaise: '0',
      balancePaise: '50000',
    },
    {
      ...base,
      id: 'f2',
      invoiceNumber: 'F-2',
      partyName: 'Bharat Kirana',
      totalPaise: '150000',
      receivedPaise: '150000',
      balancePaise: '0',
    },
    {
      ...base,
      id: 'f3',
      invoiceNumber: 'F-3',
      partyName: 'Asha Caterers',
      totalPaise: '300000',
      receivedPaise: '100000',
      balancePaise: '200000',
    },
  ];
}

it('filters a text column from its funnel and totals only the matching rows', async () => {
  const user = userEvent.setup();
  renderRegister(filterInvoices());
  await user.click(screen.getByRole('button', { name: 'Filter Party' }));
  const box = screen.getByRole('dialog', { name: 'Filter Party' });
  await user.type(within(box).getByLabelText('Party contains'), 'asha');
  await user.click(within(box).getByRole('button', { name: 'Apply' }));
  expect(tableRows()).toHaveLength(3);
  expect(screen.getByText('Total (2)')).toBeInTheDocument();
  expect(
    screen.getByRole('button', { name: 'Filter Party (on)' }),
  ).toHaveFocus();
});

it('filters a money column by a rupee range, both ends included', async () => {
  const user = userEvent.setup();
  renderRegister(filterInvoices());
  await user.click(screen.getByRole('button', { name: 'Filter Total' }));
  const box = screen.getByRole('dialog', { name: 'Filter Total' });
  await user.type(within(box).getByLabelText('Total from ₹'), '500');
  await user.type(within(box).getByLabelText('Total to ₹'), '1500');
  await user.click(within(box).getByRole('button', { name: 'Apply' }));
  expect(tableRows()).toHaveLength(3);
  expect(screen.queryByText('F-3')).not.toBeInTheDocument();
});

it('keeps the box open with a message for a wrong amount', async () => {
  const user = userEvent.setup();
  renderRegister(filterInvoices());
  await user.click(screen.getByRole('button', { name: 'Filter Due' }));
  const box = screen.getByRole('dialog', { name: 'Filter Due' });
  await user.type(within(box).getByLabelText('Due from ₹'), '900');
  await user.type(within(box).getByLabelText('Due to ₹'), '100');
  await user.click(within(box).getByRole('button', { name: 'Apply' }));
  expect(within(box).getByRole('alert')).toHaveTextContent(
    'From must not be more than To.',
  );
  expect(tableRows()).toHaveLength(4);
});

it('filters Status from its funnel and clears every column filter at once', async () => {
  const user = userEvent.setup();
  renderRegister(filterInvoices());
  await user.click(screen.getByRole('button', { name: 'Filter Status' }));
  await user.click(screen.getByRole('button', { name: 'Paid' }));
  expect(tableRows()).toHaveLength(2);
  await user.click(screen.getByRole('button', { name: 'Filter Invoice' }));
  const box = screen.getByRole('dialog', { name: 'Filter Invoice' });
  await user.type(within(box).getByLabelText('Invoice contains'), 'zzz');
  await user.keyboard('{Enter}');
  expect(tableRows()).toHaveLength(1);
  await user.click(screen.getAllByRole('button', { name: 'Clear filters' })[0]);
  expect(tableRows()).toHaveLength(4);
  expect(
    screen.getByRole('button', { name: 'Filter Invoice' }),
  ).toBeInTheDocument();
});

it('closes a filter box with Escape without changing rows', async () => {
  const user = userEvent.setup();
  renderRegister(filterInvoices());
  await user.click(screen.getByRole('button', { name: 'Filter Party' }));
  await user.type(screen.getByLabelText('Party contains'), 'asha');
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(tableRows()).toHaveLength(4);
  expect(screen.getByRole('button', { name: 'Filter Party' })).toHaveFocus();
});

it('keeps the bills of one day in saved order, newest on top or last (#228)', async () => {
  const user = userEvent.setup();
  // Rust gives the newest saved bill first; the ids are random.
  const invoices = (
    [
      ['f1', 'SAVED-5', '2026-12-24'],
      ['0a', 'SAVED-4', '2026-12-24'],
      ['c7', 'SAVED-3', '2026-12-24'],
      ['1b', 'SAVED-2', '2026-12-23'],
      ['e9', 'SAVED-1', '2026-12-23'],
    ] as const
  ).map(([id, invoiceNumber, invoiceDate]) => ({
    ...summaryRecord,
    id,
    invoiceNumber,
    invoiceDate,
  }));
  renderWidths(widthPreferences(), invoices);
  const shown = () =>
    screen
      .getAllByRole('button', { name: /^Open invoice / })
      .map((button) => button.textContent);
  const newest = ['SAVED-5', 'SAVED-4', 'SAVED-3', 'SAVED-2', 'SAVED-1'];
  expect(shown()).toEqual(newest);
  await user.click(screen.getByRole('button', { name: 'Sort by Date' }));
  expect(screen.getByRole('columnheader', { name: /Date/ })).toHaveAttribute(
    'aria-sort',
    'ascending',
  );
  expect(shown()).toEqual([...newest].reverse());
});
