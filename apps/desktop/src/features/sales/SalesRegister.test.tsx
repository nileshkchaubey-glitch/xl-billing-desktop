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
  expect(screen.getByText('Page 1 of 2')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Next' }));
  expect(screen.getByText('Page 2 of 2')).toBeInTheDocument();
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
  await user.click(screen.getByRole('button', { name: 'View invoice SYN-2' }));
  expect(open).toHaveBeenCalledWith('large');
});

it('uses the saved column preset until explicitly overridden and exposes local density', async () => {
  const user = userEvent.setup();
  render(
    <SalesRegister
      invoices={[
        { ...record, status: 'CANCELLED', balancePaise: '0', imported: true },
      ]}
      columns="STANDARD"
      search=""
      onSearch={vi.fn()}
      onNewSale={vi.fn()}
      onOpenInvoice={vi.fn()}
    />,
  );
  expect(
    screen.queryByRole('columnheader', { name: /Received/ }),
  ).not.toBeInTheDocument();
  expect(
    screen.getByText('Cancelled', { selector: '.status-badge' }),
  ).toBeInTheDocument();
  expect(screen.getByText('No amount due')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Columns' }));
  await user.click(screen.getByRole('menuitemcheckbox', { name: 'Received' }));
  expect(
    screen.getByRole('columnheader', { name: /Received/ }),
  ).toBeInTheDocument();
  await user.keyboard('{Escape}');
  await user.selectOptions(
    screen.getByLabelText('Sales row density'),
    'COMPACT',
  );
  expect(screen.getByRole('table').closest('.sales-register')).toHaveAttribute(
    'data-table-density',
    'COMPACT',
  );
});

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
      name: `View invoice ${record.invoiceNumber}`,
    }),
  );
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
  await user.type(screen.getByLabelText('Search invoices'), 'Part paid');
  expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(2);
  expect(
    screen.getByRole('button', { name: 'Open invoice PART-1' }),
  ).toBeInTheDocument();
});
