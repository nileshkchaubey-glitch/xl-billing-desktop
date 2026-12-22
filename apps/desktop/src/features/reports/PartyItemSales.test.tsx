import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import type { PartyItemSalesRow } from '../../../../../packages/contracts';
import { item, makeApi, party } from '../invoice-entry/InvoiceEditor.fixtures';
import { chooseRecord } from './lookup.fixtures';
import { Reports } from './Reports';

const saved: PartyItemSalesRow = {
  partyId: party.id,
  partyName: 'Saved Party label',
  itemId: item.id,
  itemName: 'Saved Item label',
  unit: 'pcs',
  quantityMicroUnits: '4125000',
  lineValuePaise: '123456',
  invoiceCount: 3,
  purchaseDayCount: 2,
  firstPurchaseDate: '2026-12-01',
  lastPurchaseDate: '2026-12-03',
  lastPurchaseInvoiceId: 'synthetic-invoice',
  lastPurchaseInvoiceNumber: 'XL-SYNTHETIC-1',
};

it('opens the new workspace and runs exact Party and Item filters explicitly', async () => {
  const user = userEvent.setup();
  const partyItemSales = vi.fn().mockResolvedValue({
    datasetToken: 'sales-token',
    totalRows: 1,
    rows: [saved],
    excludedUnresolvedLinesInWindow: 2,
  });
  const financialReport = vi.fn();
  const onOpenInvoice = vi.fn();
  render(
    <Reports
      api={makeApi({ partyItemSales, financialReport })}
      parties={[party]}
      items={[item]}
      onOpenInvoice={onOpenInvoice}
    />,
  );
  await user.click(
    screen.getByRole('button', { name: 'Party / Item wise Sale' }),
  );
  const region = screen.getByRole('region', {
    name: 'Party and Item sales analytics',
  });
  await chooseRecord(user, 'Party', party.name);
  await chooseRecord(user, 'Item', item.name);
  expect(partyItemSales).not.toHaveBeenCalled();
  await user.click(within(region).getByRole('button', { name: 'Run report' }));
  expect(partyItemSales).toHaveBeenCalledWith(
    expect.objectContaining({
      partyId: party.id,
      itemId: item.id,
      offset: 0,
      limit: 50,
      expectedDatasetToken: null,
    }),
  );
  const table = await within(region).findByRole('table');
  expect(within(table).getByText('Saved Party label')).toBeInTheDocument();
  expect(within(table).getByText('Saved Item label')).toBeInTheDocument();
  expect(within(table).getByText('4.125')).toBeInTheDocument();
  expect(within(table).getByText(/1,234\.56/)).toBeInTheDocument();
  expect(
    within(region).getByText(/2 imported lines without a matched item/),
  ).toBeInTheDocument();
  const invoice = within(table).getByRole('button', { name: 'XL-SYNTHETIC-1' });
  await user.click(invoice);
  expect(onOpenInvoice).toHaveBeenCalledWith(saved.lastPurchaseInvoiceId);
  await chooseRecord(user, 'Item', 'All items');
  expect(invoice).toBeDisabled();
  expect(within(region).getByText(/Filters changed/)).toBeInTheDocument();
  expect(financialReport).not.toHaveBeenCalled();
  await user.click(
    screen.getByRole('button', { name: 'Who has to pay (Outstanding)' }),
  );
  expect(
    screen.getByRole('heading', { name: 'Who has to pay (Outstanding)' }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole('region', { name: 'Party and Item sales analytics' }),
  ).not.toBeInTheDocument();
});

it('passes the dataset token to the next page and rejects changed results', async () => {
  const user = userEvent.setup();
  const rows = Array.from({ length: 50 }, (_, i) => ({
    ...saved,
    itemId: 'synthetic-' + i,
    itemName: 'Item ' + i,
  }));
  const partyItemSales = vi
    .fn()
    .mockResolvedValueOnce({
      datasetToken: 'first-token',
      totalRows: 51,
      rows,
      excludedUnresolvedLinesInWindow: 0,
    })
    .mockResolvedValueOnce({
      datasetToken: 'different-token',
      totalRows: 51,
      rows: [saved],
      excludedUnresolvedLinesInWindow: 0,
    });
  render(
    <Reports
      api={makeApi({ partyItemSales })}
      parties={[party]}
      items={[item]}
    />,
  );
  await user.click(
    screen.getByRole('button', { name: 'Party / Item wise Sale' }),
  );
  await user.click(screen.getByRole('button', { name: 'Run report' }));
  await user.click(await screen.findByRole('button', { name: 'Next' }));
  expect(partyItemSales).toHaveBeenLastCalledWith(
    expect.objectContaining({
      expectedDatasetToken: 'first-token',
      offset: 50,
      limit: 50,
    }),
  );
  expect(
    await screen.findByText(/Sale bills changed or some rows are missing/),
  ).toBeInTheDocument();
  expect(screen.queryByRole('table')).not.toBeInTheDocument();
});

it('does not present a partial page as a complete result', async () => {
  const user = userEvent.setup();
  const partyItemSales = vi.fn().mockResolvedValue({
    datasetToken: 'token',
    totalRows: 2,
    rows: [saved],
    excludedUnresolvedLinesInWindow: 0,
  });
  render(
    <Reports
      api={makeApi({ partyItemSales })}
      parties={[party]}
      items={[item]}
    />,
  );
  await user.click(
    screen.getByRole('button', { name: 'Party / Item wise Sale' }),
  );
  await user.click(screen.getByRole('button', { name: 'Run report' }));
  expect(
    await screen.findByText(/Sale bills changed or some rows are missing/),
  ).toBeInTheDocument();
  expect(screen.queryByRole('table')).not.toBeInTheDocument();
});

it('switches to token-pinned purchase details and opens the saved invoice', async () => {
  const user = userEvent.setup();
  const partyItemSales = vi.fn().mockResolvedValue({
    datasetToken: 'same-token',
    totalRows: 1,
    rows: [saved],
    excludedUnresolvedLinesInWindow: 0,
  });
  const partyItemSalesDetails = vi.fn().mockResolvedValue({
    datasetToken: 'same-token',
    totalRows: 1,
    excludedUnresolvedLinesInWindow: 0,
    rows: [
      {
        invoiceId: 'old-invoice',
        invoiceNumber: 'XL-OLD-1',
        partyId: party.id,
        partyName: 'Saved Party',
        itemId: item.id,
        itemName: 'Saved Item',
        unit: 'pcs',
        date: '2026-12-01',
        position: 0,
        imported: true,
        quantityMicroUnits: '1125000',
        ratePaise: '225',
        lineValuePaise: '253',
      },
    ],
  });
  const open = vi.fn();
  render(
    <Reports
      api={makeApi({ partyItemSales, partyItemSalesDetails })}
      parties={[party]}
      items={[item]}
      onOpenInvoice={open}
    />,
  );
  await user.click(
    screen.getByRole('button', { name: 'Party / Item wise Sale' }),
  );
  await user.click(screen.getByRole('button', { name: 'Run report' }));
  await user.click(await screen.findByRole('button', { name: 'Details' }));
  expect(partyItemSalesDetails).toHaveBeenCalledWith(
    expect.objectContaining({ expectedDatasetToken: 'same-token', offset: 0 }),
  );
  expect(await screen.findByText('Imported')).toBeInTheDocument();
  expect(screen.getByText('1.125')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'XL-OLD-1' }));
  expect(open).toHaveBeenCalledWith('old-invoice');
  await user.click(screen.getByRole('button', { name: 'Summary' }));
  expect(await screen.findByText('Saved Item label')).toBeInTheDocument();
});
