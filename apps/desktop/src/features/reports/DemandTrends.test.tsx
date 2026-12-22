import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import type { DemandTrendsReport } from '../../../../../packages/contracts';
import { item, makeApi, party } from '../invoice-entry/InvoiceEditor.fixtures';
import { DemandTrends } from './DemandTrends';
import { Reports } from './Reports';

const report: DemandTrendsReport = {
  current: { fromDate: '2026-11-07', toDate: '2026-12-06' },
  prior: { fromDate: '2026-10-08', toDate: '2026-11-06' },
  itemId: null,
  partyId: null,
  coverage: {
    importCutoff: null,
    startsBeforeCutoff: false,
    unresolvedImportedLines: 0,
    headerOnlyImports: 0,
    unattributedLines: 0,
  },
  datasetToken: 'synthetic-demand-token',
  totalRows: 1,
  rows: [
    {
      itemId: item.id,
      itemName: item.name,
      unit: 'box',
      current: {
        quantityMicroUnits: '1125001',
        lineValuePaise: '9007199254740993',
        invoiceCount: 2,
        purchaseDays: 1,
        latestInvoice: {
          id: 'current',
          date: '2026-12-06',
          number: 'XL-CURRENT',
        },
      },
      prior: {
        quantityMicroUnits: '1250001',
        lineValuePaise: '9007199254740994',
        invoiceCount: 1,
        purchaseDays: 1,
        latestInvoice: { id: 'prior', date: '2026-11-06', number: 'XL-PRIOR' },
      },
      quantityChange: { absolute: '-125000', percent: '-10.00' },
      valueChange: { absolute: '-1', percent: '0.00' },
      quantityTrend: 'LOWER',
    },
  ],
};

function setWindow() {
  fireEvent.change(screen.getByLabelText('As of date'), {
    target: { value: report.current.toDate },
  });
  fireEvent.change(screen.getByLabelText('Days in each period'), {
    target: { value: '30' },
  });
}

it('opens from Reports and applies searchable Item and Party scope with exact saved evidence', async () => {
  const user = userEvent.setup();
  const demandTrends = vi
    .fn()
    .mockResolvedValue({ ...report, itemId: item.id, partyId: party.id });
  const open = vi.fn();
  render(
    <Reports
      api={makeApi({ demandTrends })}
      items={[
        { ...item, brand: 'Synthetic Brand' },
        { ...item, id: 'other', name: 'Other Item' },
      ]}
      parties={[
        { ...party, city: 'Surat' },
        { ...party, id: 'other', name: 'Other buyer' },
      ]}
      onOpenInvoice={open}
    />,
  );
  await user.click(screen.getByRole('button', { name: 'Top Selling Items' }));
  const itemBox = screen.getByRole('combobox', { name: 'Item' });
  await user.type(itemBox, 'brand');
  expect(screen.getAllByRole('option')).toHaveLength(1);
  await user.keyboard('{Enter}');
  await user.type(
    screen.getByRole('combobox', { name: 'Party' }),
    'surat{Enter}',
  );
  setWindow();
  expect(demandTrends).not.toHaveBeenCalled();
  screen.getByRole('button', { name: 'Run report' }).focus();
  await user.keyboard('{Enter}');
  expect(demandTrends).toHaveBeenCalledWith({
    through: report.current.toDate,
    periodDays: 30,
    itemId: item.id,
    partyId: party.id,
    offset: 0,
    limit: 50,
    expectedDatasetToken: null,
  });
  const applied = await screen.findByRole('region', {
    name: 'Applied filters',
  });
  expect(applied).toHaveTextContent(
    `Showing: ${item.name} · ${party.name} · This period 07/11/2026 to 06/12/2026 · Period before 08/10/2026 to 06/11/2026`,
  );
  // Exact Rust numbers, rank, trend and the last bill of each period.
  expect(
    within(screen.getByRole('table')).getAllByRole('row')[1],
  ).toHaveTextContent(
    `${item.name}1box1.1250011.250001-0.125 (-10.00%)Less than before₹9,00,71,99,25,47,409.93₹9,00,71,99,25,47,409.94-₹0.01 (0.00%)XL-CURRENT 06/12/20262 bills on 1 dayXL-PRIOR 06/11/20261 bill on 1 day`,
  );
  const current = screen.getByRole('button', { name: 'XL-CURRENT' });
  await user.click(current);
  await user.click(screen.getByRole('button', { name: 'XL-PRIOR' }));
  expect(open.mock.calls).toEqual([['current'], ['prior']]);
  await user.type(itemBox, 'all items{Enter}');
  expect(current).toBeDisabled();
  expect(applied).toHaveTextContent(/Filters changed/);
  expect(applied).toHaveTextContent(item.name);
});

it('pins pages to applied scope and rejects stale responses', async () => {
  const user = userEvent.setup();
  const rows = Array.from({ length: 50 }, (_, index) => ({
    ...report.rows[0],
    itemId: String(index),
  }));
  const demandTrends = vi
    .fn()
    .mockResolvedValueOnce({ ...report, rows, totalRows: 51 })
    .mockResolvedValueOnce({
      ...report,
      totalRows: 51,
      datasetToken: 'wrong-token',
    });
  render(
    <DemandTrends
      api={makeApi({ demandTrends })}
      items={[item]}
      parties={[party]}
    />,
  );
  setWindow();
  await user.click(screen.getByRole('button', { name: 'Run report' }));
  const next = await screen.findByRole('button', { name: 'Next' });
  const itemBox = screen.getByRole('combobox', { name: 'Item' });
  await user.type(itemBox, `${item.name}{Enter}`);
  expect(next).toBeDisabled();
  await user.type(itemBox, 'all items{Enter}');
  await user.click(next);
  expect(demandTrends).toHaveBeenLastCalledWith(
    expect.objectContaining({
      offset: 50,
      expectedDatasetToken: report.datasetToken,
      itemId: null,
    }),
  );
  expect(await screen.findByText(/Saved bills changed/)).toBeInTheDocument();
  expect(screen.queryByRole('table')).toBeNull();
});

it('distinguishes an observed zero from incomplete history and withholds the quantity trend', async () => {
  const user = userEvent.setup();
  const row = {
    ...report.rows[0],
    quantityTrend: 'NO_PRIOR_PURCHASES' as const,
    prior: {
      quantityMicroUnits: '0',
      lineValuePaise: '0',
      invoiceCount: 0,
      purchaseDays: 0,
      latestInvoice: null,
    },
    quantityChange: { absolute: '1125001', percent: null },
    valueChange: { absolute: '9007199254740993', percent: null },
  };
  const demandTrends = vi
    .fn()
    .mockResolvedValueOnce({ ...report, rows: [row] })
    .mockResolvedValueOnce({
      ...report,
      rows: [row],
      coverage: {
        ...report.coverage,
        importCutoff: '2026-11-01',
        startsBeforeCutoff: true,
        unresolvedImportedLines: 2,
      },
    });
  render(
    <DemandTrends api={makeApi({ demandTrends })} items={[]} parties={[]} />,
  );
  setWindow();
  const run = screen.getByRole('button', { name: 'Run report' });
  await user.click(run);
  expect(await screen.findByText('No bills')).toBeInTheDocument();
  expect(screen.getByText('Not sold before')).toBeInTheDocument();
  await user.click(run);
  expect(
    await screen.findByText(/No bill found, may be missing/),
  ).toBeInTheDocument();
  expect(screen.getByText(/may not be complete/)).toHaveTextContent(
    'up to 01/11/2026. The period before starts earlier than that day. 2 old bill lines without a matched item.',
  );
  expect(screen.queryByText('Not sold before')).toBeNull();
});
