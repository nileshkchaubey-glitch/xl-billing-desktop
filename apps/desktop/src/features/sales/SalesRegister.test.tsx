import { useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import type { InvoiceSummary } from '../../../../../packages/contracts';
import { record } from '../invoice-entry/InvoiceEditor.fixtures';
import { SalesRegister } from './SalesRegister';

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
  expect(
    screen.getByRole('button', { name: 'Filters & view' }),
  ).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByRole('combobox', { name: 'Invoice source' })).toBeNull();
  expect(screen.getByText('Page 1 of 2')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Next' }));
  expect(screen.getByText('Page 2 of 2')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Filters & view' }));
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
  fireEvent.change(screen.getByLabelText('Invoice to date'), {
    target: { value: '2024-12-31' },
  });
  expect(
    screen.getByText('2 matching / 28 saved invoices'),
  ).toBeInTheDocument();
  await user.selectOptions(screen.getByLabelText('Invoice sort'), 'NUMBER_ASC');
  const rows = within(screen.getByRole('table')).getAllByRole('row');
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
  const rows = () => within(table).getAllByRole('row').slice(1);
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
  await user.click(screen.getByRole('button', { name: 'Filters & view' }));
  await user.selectOptions(screen.getByLabelText('Invoice sort'), 'DATE_DESC');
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
  expect(
    within(screen.getByRole('table')).getAllByRole('row')[1],
  ).toHaveTextContent('SYN-1');
  await user.click(screen.getByRole('button', { name: 'Sort by Total' }));
  expect(
    within(screen.getByRole('table')).getAllByRole('row')[1],
  ).toHaveTextContent('SYN-2');
  expect(invoices[0].id).toBe('large');
  await user.click(screen.getByRole('button', { name: 'Sort by Due' }));
  expect(screen.getByRole('columnheader', { name: /Due/ })).toHaveAttribute(
    'aria-sort',
    'ascending',
  );
  expect(
    within(screen.getByRole('table')).getAllByRole('row')[1],
  ).toHaveTextContent('SYN-1');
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
  'always shows Date and allows Received to be toggled in the %s preset',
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
      screen.getByText('Cancelled', { selector: '.status-badge' }),
    ).toBeInTheDocument();
    expect(screen.getByText('No amount due')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Filters & view' }));
    await user.click(screen.getByRole('button', { name: 'Columns' }));
    const menu = within(screen.getByRole('menu', { name: 'Columns' }));
    expect(menu.queryByRole('menuitemcheckbox', { name: /Date/ })).toBeNull();
    expect(menu.queryByRole('menuitem', { name: /Date/ })).toBeNull();
    expect(menu.getAllByRole('menuitemcheckbox')).toHaveLength(1);
    const received = menu.getByRole('menuitemcheckbox', { name: 'Received' });
    expect(received).toHaveAttribute(
      'aria-checked',
      String(receivedInitiallyShown),
    );
    await user.click(received);
    expect(
      screen.queryByRole('columnheader', { name: /Received/ }) !== null,
    ).toBe(!receivedInitiallyShown);
    expect(
      screen.getByRole('cell', { name: '18/10/2026' }),
    ).toBeInTheDocument();
    await user.click(received);
    expect(
      screen.queryByRole('columnheader', { name: /Received/ }) !== null,
    ).toBe(receivedInitiallyShown);
    await user.keyboard('{Escape}');
    await user.selectOptions(
      screen.getByLabelText('Sales row density'),
      'COMPACT',
    );
    expect(
      screen.getByRole('table').closest('.sales-register'),
    ).toHaveAttribute('data-table-density', 'COMPACT');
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
  const row = within(screen.getByRole('table')).getAllByRole('row')[1];
  expect(within(row).getByText('Imported')).toBeVisible();
  expect(within(row).getByText('Part paid')).toBeVisible();
  expect(within(row).getByText('₹25.00')).toBeVisible();
  expect(within(row).getByText('₹65.00')).toBeVisible();
  expect(screen.queryByText('₹35.00')).not.toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: /Export CSV/ }),
  ).not.toBeInTheDocument();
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
  await user.click(screen.getByRole('button', { name: 'Filters & view' }));
  for (const [status, number] of [
    ['Paid', 'PAID-1'],
    ['Partially paid', 'PART-1'],
    ['Unpaid', 'DUE-1'],
    ['Cancelled', 'CANCELLED-1'],
  ]) {
    await user.selectOptions(screen.getByLabelText('Invoice status'), status);
    const rows = within(screen.getByRole('table')).getAllByRole('row');
    expect(rows).toHaveLength(2);
    expect(rows[1]).toHaveTextContent(number);
  }
  await user.selectOptions(screen.getByLabelText('Invoice status'), 'ALL');
  await user.click(screen.getByRole('button', { name: 'Due' }));
  expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(3);
  expect(
    screen.queryByRole('button', { name: 'Open invoice CANCELLED-1' }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: 'Open invoice PAID-1' }),
  ).toBeNull();
  await user.click(screen.getByRole('button', { name: 'All' }));
  await user.type(screen.getByLabelText('Search invoices'), 'Part paid');
  expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(2);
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
      await user.click(screen.getByRole('button', { name: label }));
      expect(screen.getByRole('button', { name: label })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      const expected = invoices.filter(
        (invoice) => invoice.invoiceDate >= from && invoice.invoiceDate <= to,
      );
      expect(
        within(screen.getByRole('table')).getAllByRole('row'),
      ).toHaveLength(expected.length + 1);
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
    await user.click(screen.getByRole('button', { name: 'Choose dates' }));
    expect(screen.getByLabelText('Invoice from date')).toHaveValue(
      dates.monthStart,
    );
    expect(screen.getByLabelText('Invoice to date')).toHaveValue(dates.today);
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
  const totals = within(
    screen.getByRole('region', { name: 'Filtered invoice totals' }),
  );
  expect(totals.getByText('26 Active')).toBeVisible();
  expect(totals.getByText('₹9,00,71,99,25,49,909.93')).toBeVisible();
  expect(totals.getByText('₹650.00')).toBeVisible();
  expect(totals.getByText('₹9,00,71,99,25,48,999.93')).toBeVisible();
  expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(
    26,
  );
  await user.click(screen.getByRole('button', { name: 'Next' }));
  expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(3);
  expect(totals.getByText('₹650.00')).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Filters & view' }));
  await user.selectOptions(screen.getByLabelText('Invoice source'), 'IMPORTED');
  expect(totals.getByText('1 Active')).toBeVisible();
  expect(totals.getByText('₹25.00')).toBeVisible();
  expect(totals.queryByText('₹35.00')).toBeNull();
  expect(totals.queryByText('₹650.00')).toBeNull();
  await user.selectOptions(
    screen.getByLabelText('Invoice status'),
    'Cancelled',
  );
  expect(totals.getByText('0 Active')).toBeVisible();
  expect(totals.getAllByText('₹0.00')).toHaveLength(3);
});
