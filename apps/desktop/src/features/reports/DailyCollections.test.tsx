import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { makeApi, party } from '../invoice-entry/InvoiceEditor.fixtures';
import { todayInIndia } from '../../lib/money';
import { DailyCollections } from './DailyCollections';
import { Reports } from './Reports';

it('displays active receipt-method totals from the native API on opening', async () => {
  const today = todayInIndia();
  const listPayments = vi.fn().mockResolvedValue({
    rows: [
      {
        id: 'synthetic-upi',
        paymentDate: today,
        partyId: party.id,
        method: 'UPI',
        status: 'ACTIVE',
        amountPaise: '1200',
      },
    ],
    totalRows: 1,
    activeTotalPaise: '1200',
  });
  render(
    <DailyCollections api={makeApi({ listPayments })} parties={[party]} />,
  );
  const cards = await screen.findByLabelText('Collections by payment method');
  expect(cards).toHaveTextContent('UPI₹12.00');
  expect(cards).toHaveTextContent('Cash₹0.00');
  const table = screen.getByRole('region', { name: 'Daily collection table' });
  expect(table).toHaveTextContent(today);
  expect(table).toHaveTextContent('₹12.00');
  expect(listPayments).toHaveBeenCalledWith({
    fromDate: today,
    toDate: today,
    partyId: null,
    offset: 0,
    limit: 200,
  });
});

it('preserves date validation and filters one Party only after Run summary', async () => {
  const user = userEvent.setup();
  const listPayments = vi.fn().mockResolvedValue({
    rows: [],
    totalRows: 0,
    activeTotalPaise: '0',
  });
  render(
    <DailyCollections api={makeApi({ listPayments })} parties={[party]} />,
  );
  await screen.findByText('No receipts in this period.');
  const scope = screen.getByRole('region', {
    name: 'Applied collection filters',
  });
  expect(scope).toHaveTextContent('All Parties');
  const requestsBeforeEdit = listPayments.mock.calls.length;
  await user.selectOptions(screen.getByLabelText('Party'), party.id);
  expect(scope).toHaveTextContent('All Parties');
  expect(scope).toHaveTextContent('Filters changed');
  expect(listPayments).toHaveBeenCalledTimes(requestsBeforeEdit);
  await user.click(screen.getByRole('button', { name: 'Run summary' }));
  await waitFor(() =>
    expect(listPayments).toHaveBeenCalledWith({
      fromDate: todayInIndia(),
      toDate: todayInIndia(),
      partyId: party.id,
      limit: 200,
      offset: 0,
    }),
  );
  expect(scope).toHaveTextContent(party.name);
  expect(scope).not.toHaveTextContent('Filters changed');
});

it('routes between collection view and existing native financial reports', async () => {
  const user = userEvent.setup();
  const listPayments = vi.fn().mockResolvedValue({
    rows: [],
    totalRows: 0,
    activeTotalPaise: '0',
  });
  const financialReport = vi.fn();
  render(
    <Reports
      api={makeApi({ listPayments, financialReport })}
      parties={[party]}
    />,
  );
  await user.click(
    screen.getByRole('button', {
      name: /Daily collection Cash, UPI and Bank by date/,
    }),
  );
  expect(await screen.findByText('No receipts in this period.')).toBeVisible();
  expect(financialReport).not.toHaveBeenCalled();
  expect(
    screen.queryByRole('button', { name: 'Export all rows (CSV)' }),
  ).not.toBeInTheDocument();
  await user.click(
    screen.getByRole('button', {
      name: /Who owes me Outstanding invoices and openings/,
    }),
  );
  expect(screen.getByLabelText('Report')).toHaveValue('RECEIVABLES');
  expect(
    screen.queryByLabelText('Daily collection summary'),
  ).not.toBeInTheDocument();
});
