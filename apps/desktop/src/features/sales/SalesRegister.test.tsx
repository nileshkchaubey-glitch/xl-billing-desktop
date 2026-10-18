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
  await user.selectOptions(screen.getByLabelText('Invoice sort'), 'NUMBER');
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
});
