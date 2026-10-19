import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { makeApi, party } from '../invoice-entry/InvoiceEditor.fixtures';
import { todayInIndia } from '../../lib/money';
import { Reports } from './Reports';

const empty = {
  datasetToken: 'synthetic-dataset',
  rows: [],
  totalRows: 0,
  debitPaise: '0',
  creditPaise: '0',
  balancePaise: '0',
  openingBalancePaise: '0',
  closingBalancePaise: '0',
};

it('automatically opens the selected Party statement across all historical dates', async () => {
  const financialReport = vi.fn().mockResolvedValue(empty);
  render(
    <Reports
      api={makeApi({ financialReport })}
      parties={[party]}
      initialPartyId={party.id}
    />,
  );
  await waitFor(() => expect(financialReport).toHaveBeenCalledOnce());
  expect(financialReport).toHaveBeenCalledWith({
    kind: 'STATEMENT',
    partyId: party.id,
    fromDate: null,
    toDate: null,
    asOfDate: todayInIndia(),
    offset: 0,
    limit: 50,
  });
  expect(screen.getByLabelText('Party')).toHaveValue(party.id);
  expect(screen.getByLabelText('Report')).toHaveValue('STATEMENT');
  expect(
    await screen.findByRole('heading', { name: 'Party statement' }),
  ).toBeVisible();
});

it('preserves the normal Reports entry without an automatic request', () => {
  const financialReport = vi.fn().mockResolvedValue(empty);
  render(<Reports api={makeApi({ financialReport })} parties={[party]} />);
  expect(financialReport).not.toHaveBeenCalled();
  expect(screen.getByLabelText('Report')).toHaveValue('RECEIVABLES');
  expect(screen.getByLabelText('Party')).toHaveValue('');
});

it('selects supported report families by keyboard and runs the selected filters explicitly', async () => {
  const user = userEvent.setup();
  const financialReport = vi.fn().mockResolvedValue(empty);
  render(<Reports api={makeApi({ financialReport })} parties={[party]} />);
  const sales = screen.getByRole('button', {
    name: /Sales Saved sales by their original dates/,
  });
  sales.focus();
  await user.keyboard('{Enter}');
  expect(sales).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByLabelText('Report')).toHaveValue('SALES');
  await user.selectOptions(screen.getByLabelText('Report'), 'AGING');
  expect(screen.getByLabelText('Report')).toHaveValue('AGING');
  expect(financialReport).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Run report' }));
  expect(financialReport).toHaveBeenCalledWith({
    kind: 'AGING',
    partyId: null,
    fromDate: null,
    toDate: null,
    asOfDate: todayInIndia(),
    offset: 0,
    limit: 50,
  });
  expect(
    await screen.findByText('No records match these filters.'),
  ).toBeVisible();
});

it('opens the existing receipt ledger without inventing a Payments report or Print action', async () => {
  const user = userEvent.setup();
  const financialReport = vi.fn().mockResolvedValue(empty);
  const onShowPayments = vi.fn();
  render(
    <Reports
      api={makeApi({ financialReport })}
      parties={[party]}
      onShowPayments={onShowPayments}
    />,
  );
  await user.click(
    screen.getByRole('button', {
      name: /Payments received Open receipt ledger/,
    }),
  );
  expect(onShowPayments).toHaveBeenCalledOnce();
  expect(financialReport).not.toHaveBeenCalled();
  expect(
    screen.queryByRole('button', { name: 'Print' }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole('option', { name: 'Payments received' }),
  ).not.toBeInTheDocument();
});

it('embeds the real Party statement and exact amounts without duplicate page headers or report families', async () => {
  const financialReport = vi.fn().mockResolvedValue({
    ...empty,
    openingBalancePaise: '9007199254740993',
    closingBalancePaise: '9007199254740993',
    totalRows: 1,
    rows: [
      {
        id: 'synthetic-opening',
        date: '2026-10-19',
        kind: 'OPENING',
        reference: 'Verified independent opening',
        partyName: party.name,
        debitPaise: '9007199254740993',
        creditPaise: '0',
        balancePaise: '9007199254740993',
        dueDate: null,
        agingBucket: 'CURRENT',
      },
    ],
  });
  render(
    <Reports
      api={makeApi({ financialReport })}
      parties={[party]}
      initialPartyId={party.id}
      embedded
    />,
  );
  expect(
    await screen.findByRole('heading', { name: 'Party statement' }),
  ).toBeVisible();
  expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument();
  expect(
    screen.queryByRole('group', { name: 'Choose a report' }),
  ).not.toBeInTheDocument();
  expect(screen.getByText('Opening: ₹9,00,71,99,25,47,409.93')).toBeVisible();
  expect(
    screen.getByRole('region', { name: 'Report records' }),
  ).toHaveAttribute('tabindex', '0');
  expect(
    screen.getByRole('button', { name: 'Export all rows (CSV)' }),
  ).toBeEnabled();
});

it('keeps date and Party validation before issuing a report request', async () => {
  const user = userEvent.setup();
  const financialReport = vi.fn().mockResolvedValue(empty);
  render(<Reports api={makeApi({ financialReport })} parties={[party]} />);
  await user.type(screen.getByLabelText('From date'), '2026-10-20');
  await user.type(screen.getByLabelText('To date'), '2026-10-19');
  await user.click(screen.getByRole('button', { name: 'Run report' }));
  expect(screen.getByRole('alert')).toHaveTextContent(
    'From date must be on or before To date',
  );
  expect(financialReport).not.toHaveBeenCalled();
  await user.clear(screen.getByLabelText('From date'));
  await user.click(
    screen.getByRole('button', {
      name: /Party statement Bills, receipts and adjustments/,
    }),
  );
  await user.click(screen.getByRole('button', { name: 'Run report' }));
  expect(screen.getByRole('alert')).toHaveTextContent(
    'Select a Party for a statement',
  );
  expect(financialReport).not.toHaveBeenCalled();
});
