import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import type {
  ItemStockLedger,
  StockCorrection,
  StockSummary,
  StockSummaryRow,
} from '../../../../../packages/contracts';
import { item, makeApi } from '../invoice-entry/InvoiceEditor.fixtures';
import {
  ItemStockLedgerReport,
  StockCorrectionsReport,
  StockSummaryReport,
} from './StockReports';

function stockRow(
  over: Partial<StockSummaryRow> & Pick<StockSummaryRow, 'itemId'>,
): StockSummaryRow {
  return {
    itemName: `Synthetic ${over.itemId}`,
    unit: 'pcs',
    qtyPrecision: 0,
    active: true,
    qty: '0',
    valuePaise: '0',
    unitCostMillipaise: null,
    minStock: null,
    status: 'OK',
    short: false,
    low: false,
    costMissing: false,
    ...over,
  };
}

const summary: StockSummary = {
  startDate: '2026-10-01',
  asOfDate: null,
  totalValuePaise: '67100',
  shortCount: 1,
  lowCount: 1,
  costMissingCount: 1,
  rows: [
    stockRow({
      itemId: 'container',
      itemName: 'Synthetic Container',
      qty: '500',
      valuePaise: '67500',
      unitCostMillipaise: '135000',
      minStock: '600',
      status: 'LOW',
      low: true,
    }),
    stockRow({
      itemId: 'foil',
      itemName: 'Synthetic Foil roll',
      qty: '-20',
      valuePaise: '-400',
      unitCostMillipaise: '120000',
      status: 'SHORT',
      short: true,
    }),
    stockRow({
      itemId: 'tape',
      itemName: 'Synthetic Tape',
      qty: '10',
      status: 'COST_MISSING',
      costMissing: true,
    }),
    stockRow({
      itemId: 'cup',
      itemName: 'Synthetic Cup',
      qty: '4',
      valuePaise: '0',
      unitCostMillipaise: '0',
    }),
  ],
};

function blobText(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob);
  });
}

function captureCsv() {
  const blobs: Blob[] = [];
  Object.assign(URL, {
    createObjectURL: (blob: Blob) => {
      blobs.push(blob);
      return 'blob:stock-report';
    },
    revokeObjectURL: () => undefined,
  });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(
    () => undefined,
  );
  return async () =>
    (await blobText(blobs[blobs.length - 1]))
      .replace(/^\uFEFF/, '')
      .split('\r\n');
}

afterEach(() => vi.restoreAllMocks());

it('shows the Stock Summary from Rust with its total, statuses and CSV', async () => {
  const user = userEvent.setup();
  const stockSummary = vi.fn().mockResolvedValue(summary);
  const csv = captureCsv();
  render(<StockSummaryReport api={makeApi({ stockSummary })} />);
  expect(await screen.findByTestId('stock-total-value')).toHaveTextContent(
    '₹671.00',
  );
  expect(stockSummary).toHaveBeenCalledWith({ asOfDate: null });
  const table = screen.getByRole('region', { name: 'Stock Summary rows' });
  const rows = within(table).getAllByRole('row');
  // Header, 4 items, total.
  expect(rows).toHaveLength(6);
  expect(rows[1]).toHaveTextContent('Synthetic Container');
  expect(rows[1]).toHaveTextContent('₹1.35');
  expect(rows[1]).toHaveTextContent('Low');
  expect(rows[2]).toHaveTextContent('Short');
  expect(rows[3]).toHaveTextContent('Cost missing');
  expect(rows[5]).toHaveTextContent('Total (4 items)');
  expect(rows[5]).toHaveTextContent('₹671.00');
  await user.click(screen.getByRole('button', { name: 'Export CSV' }));
  const lines = await csv();
  expect(lines[0]).toBe(
    '"Item","Qty","Unit","Avg cost","Stock value","Min stock","Status"',
  );
  expect(lines[1]).toBe(
    '"Synthetic Container","500","pcs","1.35","675.00","600","Low"',
  );
  // Minus numbers stay numbers, so the total in Excel counts them (#223).
  expect(lines[2]).toBe(
    '"Synthetic Foil roll","-20","pcs","1.20","-4.00","","Short"',
  );
  expect(lines[5]).toBe('"Total (4 items)","","","","671.00","",""');
});

it('runs Stock as on a date and narrows the list by item and status', async () => {
  const user = userEvent.setup();
  const stockSummary = vi.fn().mockResolvedValue(summary);
  render(<StockSummaryReport api={makeApi({ stockSummary })} />);
  await screen.findByTestId('stock-total-value');
  await user.type(screen.getByLabelText(/Stock as on/), '2026-10-05');
  await user.click(screen.getByRole('button', { name: 'Run report' }));
  await waitFor(() =>
    expect(stockSummary).toHaveBeenLastCalledWith({ asOfDate: '2026-10-05' }),
  );
  await screen.findByTestId('stock-total-value');
  await user.selectOptions(
    screen.getByRole('combobox', { name: 'Status' }),
    'SHORT',
  );
  const table = screen.getByRole('region', { name: 'Stock Summary rows' });
  expect(within(table).getAllByRole('row')).toHaveLength(3);
  // A narrowed list totals its own rows exactly.
  expect(
    within(table).getByText('Total (1 item)').closest('tr'),
  ).toHaveTextContent('-₹4.00');
  await user.selectOptions(
    screen.getByRole('combobox', { name: 'Status' }),
    'ALL',
  );
  await user.type(screen.getByLabelText('Find item'), 'tape');
  expect(within(table).getAllByRole('row')).toHaveLength(3);
  await user.keyboard('{Escape}');
  expect(screen.getByLabelText('Find item')).toHaveValue('');
  expect(within(table).getAllByRole('row')).toHaveLength(6);
});

it('Low / Short / Cost missing lists only items that need attention', async () => {
  const stockSummary = vi.fn().mockResolvedValue(summary);
  render(<StockSummaryReport api={makeApi({ stockSummary })} attentionOnly />);
  const table = await screen.findByRole('region', {
    name: 'Low / Short / Cost missing rows',
  });
  const rows = within(table).getAllByRole('row');
  expect(rows).toHaveLength(5);
  expect(table).not.toHaveTextContent('Synthetic Cup');
  expect(rows[4]).toHaveTextContent('Total (3 items)');
  expect(rows[4]).toHaveTextContent('₹671.00');
});

it('tells the owner to save Opening stock before stock starts', async () => {
  const stockSummary = vi.fn().mockResolvedValue({
    ...summary,
    startDate: null,
    rows: [],
    totalValuePaise: '0',
  });
  render(<StockSummaryReport api={makeApi({ stockSummary })} />);
  expect(
    await screen.findByText(/Stock has not started yet/),
  ).toBeInTheDocument();
  expect(screen.queryByTestId('stock-total-value')).not.toBeInTheDocument();
});

const ledger: ItemStockLedger = {
  itemId: 'container',
  itemName: 'Synthetic Container',
  unit: 'pcs',
  startDate: '2026-10-01',
  openingQty: '700',
  openingValuePaise: '94500',
  inQty: '0',
  outQty: '200',
  inValuePaise: '0',
  outValuePaise: '27000',
  closingQty: '500',
  closingValuePaise: '67500',
  rows: [
    {
      id: 'm3',
      seq: 3,
      businessDate: '2026-10-15',
      kind: 'SALE',
      sourceType: 'INVOICE',
      sourceId: 'invoice-1',
      sourceReference: 'XL/2026-27/0001',
      inQty: '0',
      outQty: '200',
      valuePaise: '-27000',
      costStatus: 'EXACT',
      balanceQty: '500',
      balanceValuePaise: '67500',
      reason: '',
    },
  ],
};

it('Item Stock Ledger needs an item, then shows opening, in, out and balance', async () => {
  const user = userEvent.setup();
  const itemStockLedger = vi.fn().mockResolvedValue(ledger);
  const csv = captureCsv();
  render(
    <ItemStockLedgerReport
      api={makeApi({ itemStockLedger })}
      items={[{ ...item, id: 'container', name: 'Synthetic Container' }]}
    />,
  );
  await user.click(screen.getByRole('button', { name: 'Run report' }));
  const itemBox = screen.getByRole('combobox', { name: 'Item' });
  expect(itemBox).toHaveAccessibleDescription('Choose an item.');
  expect(itemBox).toHaveFocus();
  expect(itemStockLedger).not.toHaveBeenCalled();
  await user.type(itemBox, 'container{Enter}');
  expect(itemBox).toHaveValue('Synthetic Container · pcs');
  await user.selectOptions(screen.getByLabelText('Dates'), 'Choose dates');
  await user.type(screen.getByLabelText('From date'), '2026-10-12');
  await user.type(screen.getByLabelText('To date'), '2026-10-31');
  await user.click(screen.getByRole('button', { name: 'Run report' }));
  expect(itemStockLedger).toHaveBeenCalledWith({
    itemId: 'container',
    fromDate: '2026-10-12',
    toDate: '2026-10-31',
  });
  expect(await screen.findByTestId('ledger-closing')).toHaveTextContent(
    '500 pcs',
  );
  const totals = screen.getByRole('region', {
    name: 'Item stock ledger totals',
  });
  expect(totals).toHaveTextContent('Opening700 pcs₹945.00');
  const table = screen.getByRole('region', {
    name: 'Stock ledger Synthetic Container rows',
  });
  expect(within(table).getAllByRole('row')[1]).toHaveTextContent(
    'XL/2026-27/0001',
  );
  await user.click(screen.getByRole('button', { name: 'Export CSV' }));
  const lines = await csv();
  expect(lines[1]).toBe(
    `"15/10/2026","Sale","XL/2026-27/0001","0","200","-270.00","500","675.00","EXACT"`,
  );
  expect(lines[2]).toBe('"Total (1 row)","","","0","200","","500","675.00",""');
});

const correction: StockCorrection = {
  id: 'c1',
  kind: 'COUNT',
  number: 'SC/2026-27/0001',
  businessDate: '2026-12-01',
  reason: 'Count difference',
  createdAt: '2026-12-01T05:00:00Z',
  valueChangePaise: '-260',
  lines: [],
};

it('Stock corrections pages through every correction and totals the value change', async () => {
  const user = userEvent.setup();
  const first = Array.from({ length: 100 }, (_, index) => ({
    ...correction,
    id: `c${index}`,
    valueChangePaise: '10',
  }));
  const listStockCorrections = vi
    .fn()
    .mockResolvedValueOnce({ rows: first, totalRows: 101 })
    .mockResolvedValueOnce({ rows: [correction], totalRows: 101 })
    .mockResolvedValue({ rows: [correction], totalRows: 1 });
  render(<StockCorrectionsReport api={makeApi({ listStockCorrections })} />);
  const table = await screen.findByRole('region', {
    name: 'Stock corrections rows',
  });
  expect(listStockCorrections).toHaveBeenNthCalledWith(2, {
    kind: null,
    fromDate: null,
    toDate: null,
    offset: 100,
    limit: 100,
  });
  // 100 × ₹0.10 − ₹2.60 = ₹7.40.
  expect(
    within(table).getByText('Total (101 corrections)').closest('tr'),
  ).toHaveTextContent('+₹7.40');
  await user.selectOptions(screen.getByLabelText('Kind'), 'COUNT');
  await user.click(screen.getByRole('button', { name: 'Run report' }));
  await waitFor(() =>
    expect(listStockCorrections).toHaveBeenLastCalledWith({
      kind: 'COUNT',
      fromDate: null,
      toDate: null,
      offset: 0,
      limit: 100,
    }),
  );
  expect(await screen.findByText('Total (1 correction)')).toBeInTheDocument();
});

it('Cost missing opens Item costs, only when an item has no cost (#243)', async () => {
  const user = userEvent.setup();
  const onItemCosts = vi.fn();
  const show = (over: Partial<StockSummary>) =>
    render(
      <StockSummaryReport
        api={makeApi({
          stockSummary: vi.fn().mockResolvedValue({ ...summary, ...over }),
        })}
        onItemCosts={onItemCosts}
      />,
    );
  const { unmount } = show({});
  await user.click(await screen.findByRole('button', { name: 'Fill costs' }));
  expect(onItemCosts).toHaveBeenCalledOnce();
  unmount();
  // No cost missing, only in an inactive item, or only on a past day.
  const missing = (over: Partial<StockSummaryRow>) => ({
    rows: [stockRow({ itemId: 'tape', costMissing: true, ...over })],
  });
  for (const over of [
    { costMissingCount: 0, ...missing({ costMissing: false }) },
    missing({ active: false }),
    { asOfDate: '2026-10-05' },
  ]) {
    const { unmount: close } = show(over);
    expect(await screen.findByTestId('stock-total-value')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Fill costs' })).toBeNull();
    close();
  }
});
