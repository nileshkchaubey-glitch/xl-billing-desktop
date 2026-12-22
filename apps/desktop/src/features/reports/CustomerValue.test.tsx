import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import type { CustomerValueReport } from '../../../../../packages/contracts';
import { makeApi, party } from '../invoice-entry/InvoiceEditor.fixtures';
import { CustomerValue } from './CustomerValue';
import { Reports } from './Reports';

const report: CustomerValueReport = {
  datasetToken: 'synthetic-customer-token',
  historyFrom: '2025-12-07',
  current: { fromDate: '2026-11-07', toDate: '2026-12-06' },
  prior: { fromDate: '2026-10-08', toDate: '2026-11-06' },
  importCutoff: '2026-11-01',
  comparisonMayBeIncomplete: true,
  highValueThresholdPaise: null,
  totalRows: 1,
  rows: [
    {
      partyId: party.id,
      partyName: party.name,
      current: {
        netPaise: '9007199254740993',
        invoiceCount: 2,
        purchaseDays: 1,
      },
      prior: { netPaise: '0', invoiceCount: 0, purchaseDays: 0 },
      changePaise: '9007199254740993',
      changePercent: null,
      firstObservedDate: '2026-12-01',
      lastPurchaseDate: '2026-12-01',
      lastInvoiceId: 'latest-customer-invoice',
      lastInvoiceNumber: 'XL-SYNTHETIC',
      daysSince: 5,
      historyPurchaseDays: 1,
      gaps: { minDays: null, maxDays: null, medianDays: null },
      cadenceSupported: false,
      signals: ['NEW_OBSERVED'],
    },
  ],
};

it('opens the report from Reports and displays the applied dates, coverage and exact invoice evidence', async () => {
  const user = userEvent.setup();
  const customerValue = vi.fn().mockResolvedValue(report);
  const open = vi.fn();
  render(
    <Reports
      api={makeApi({ customerValue })}
      parties={[party]}
      onOpenInvoice={open}
    />,
  );
  await user.click(
    screen.getByRole('button', { name: 'Best Customers / Buying less' }),
  );
  expect(customerValue).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('As of date'), {
    target: { value: '2026-12-06' },
  });
  await user.selectOptions(screen.getByLabelText('Days in each period'), '30');
  await user.type(
    screen.getByRole('combobox', { name: 'Party' }),
    `${party.name}{Enter}`,
  );
  await user.click(screen.getByRole('button', { name: 'Run report' }));
  expect(customerValue).toHaveBeenCalledWith({
    through: '2026-12-06',
    periodDays: 30,
    partyId: party.id,
    signal: null,
    offset: 0,
    limit: 50,
    expectedDatasetToken: null,
  });
  const invoice = await screen.findByRole('button', { name: 'XL-SYNTHETIC' });
  const applied = screen.getByRole('region', { name: 'Applied filters' });
  expect(applied).toHaveTextContent(
    `Showing: ${party.name} · All types · This period 07/11/2026 to 06/12/2026 · Period before 08/10/2026 to 06/11/2026`,
  );
  expect(
    screen.getByText(/Old records were brought in up to 01\/11\/2026/),
  ).toHaveTextContent(/“Not buying now” are not shown/);
  expect(screen.getAllByRole('row')[1]).toHaveTextContent(
    `${party.name}XL-SYNTHETIC01/12/2026 · 5 days agoNew₹9,00,71,99,25,47,409.93₹0.00₹9,00,71,99,25,47,409.93No sale before2 / 01 / 001/12/2026Too few bills1 buying day`,
  );
  await user.click(invoice);
  expect(open).toHaveBeenCalledWith('latest-customer-invoice');
  await user.selectOptions(
    screen.getByLabelText('Customer type'),
    'Buying less',
  );
  expect(invoice).toBeDisabled();
  expect(applied).toHaveTextContent('All types');
  expect(applied).toHaveTextContent(/Filters changed/);
});

it('requires applying filter edits before paging and clears rows if the dataset changes', async () => {
  const user = userEvent.setup();
  const rows = Array.from({ length: 50 }, (_, index) => ({
    ...report.rows[0],
    partyId: `party-${index}`,
  }));
  const customerValue = vi
    .fn()
    .mockResolvedValueOnce({ ...report, rows, totalRows: 51 })
    .mockResolvedValueOnce({
      ...report,
      datasetToken: 'changed',
      totalRows: 51,
    });
  render(<CustomerValue api={makeApi({ customerValue })} parties={[]} />);
  fireEvent.change(screen.getByLabelText('As of date'), {
    target: { value: '2026-12-06' },
  });
  await user.selectOptions(screen.getByLabelText('Days in each period'), '30');
  await user.click(screen.getByRole('button', { name: 'Run report' }));
  const next = await screen.findByRole('button', { name: 'Next' });
  await user.selectOptions(screen.getByLabelText('Days in each period'), '90');
  expect(next).toBeDisabled();
  await user.selectOptions(screen.getByLabelText('Days in each period'), '30');
  await user.click(next);
  expect(customerValue).toHaveBeenLastCalledWith(
    expect.objectContaining({
      offset: 50,
      expectedDatasetToken: report.datasetToken,
    }),
  );
  expect(await screen.findByText(/Saved bills changed/)).toBeInTheDocument();
  expect(screen.queryByRole('table')).not.toBeInTheDocument();
});
