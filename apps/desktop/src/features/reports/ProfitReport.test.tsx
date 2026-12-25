import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type {
  BillProfit,
  ProfitFilter,
  ProfitReport as Report,
  ProfitRow,
} from '../../../../../packages/contracts';
import { makeApi } from '../invoice-entry/InvoiceEditor.fixtures';
import { ProfitReport } from './ProfitReport';

// Proof 5 of #103: three bills with a cost and one without, 916.00 = 10.8%.
const bill = (
  id: string,
  date: string,
  sale: string,
  cost: string | null,
  profit: string | null,
  percent: string | null,
  more: Partial<BillProfit> = {},
): BillProfit => ({
  invoiceId: id,
  invoiceNumber: `XL/2026-27/${id}`,
  invoiceDate: date,
  partyId: 'party',
  partyName: `Synthetic Party ${id}`,
  status: profit === null ? 'MISSING' : 'EXACT',
  salePaise: sale,
  costPaise: cost,
  profitPaise: profit,
  percentOfSale: percent,
  missingItems: [],
  ...more,
});

const totals = {
  billCount: 4,
  countedCount: 3,
  estimatedCount: 1,
  needCostCount: 1,
  importedCount: 2,
  salePaise: '850000',
  costPaise: '758400',
  profitPaise: '91600',
  percentOfSale: '10.8',
  stockCostAdjustmentsPaise: '0',
  stockCorrectionsPaise: '0',
  purchaseChargesPaise: '0',
  purchaseDiscountsPaise: '0',
  profitAfterPaise: '91600',
};

const byBill: Report = {
  ...totals,
  rows: [],
  bills: [
    bill('0', '2026-10-01', '5000', null, null, null, { status: 'IMPORTED' }),
    bill('1', '2026-11-30', '220000', '194400', '25600', '11.6'),
    bill('2', '2026-12-01', '480000', '408000', '72000', '15.0', {
      status: 'ESTIMATED',
    }),
    bill('3', '2026-12-02', '150000', '156000', '-6000', '-4.0'),
    bill('4', '2026-12-02', '95000', null, null, null, {
      missingItems: [{ itemId: 'spoon', itemName: 'Synthetic Spoon' }],
    }),
  ],
};

const group = (
  id: string,
  counted: number,
  bills: number,
  sale: string,
  cost: string,
  profit: string,
  percent: string | null,
): ProfitRow => ({
  id,
  name: `Synthetic ${id}`,
  billCount: bills,
  countedCount: counted,
  estimatedCount: 0,
  salePaise: sale,
  costPaise: cost,
  profitPaise: profit,
  percentOfSale: percent,
});

const byItem: Report = {
  ...totals,
  bills: [],
  rows: [
    group('Cup', 2, 3, '220000', '194400', '25600', '11.6'),
    group('Foil', 1, 1, '150000', '156000', '-6000', '-4.0'),
    group('Lid', 1, 1, '480000', '408000', '72000', '15.0'),
    group('Spoon', 0, 1, '0', '0', '0', null),
  ],
  stockCostAdjustmentsPaise: '-200',
  stockCorrectionsPaise: '-260',
  profitAfterPaise: '91140',
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-25T06:00:00Z') });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const rows = (name: string) =>
  within(screen.getByRole('region', { name: `${name} rows` })).getAllByRole(
    'row',
  );
const firstCells = (name: string, cell = 1) =>
  rows(name)
    .slice(1, -1)
    .map((row) => within(row).getAllByRole('cell')[cell].textContent);

function captureCsv() {
  const blobs: Blob[] = [];
  Object.assign(URL, {
    createObjectURL: (blob: Blob) => {
      blobs.push(blob);
      return 'blob:profit';
    },
    revokeObjectURL: () => undefined,
  });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(
    () => undefined,
  );
  return () =>
    new Promise<string[]>((resolve) => {
      const reader = new FileReader();
      reader.onload = () =>
        resolve(
          String(reader.result)
            .replace(/^\uFEFF/, '')
            .split('\r\n'),
        );
      reader.readAsText(blobs[blobs.length - 1]);
    });
}

it('shows bill wise profit, the counted bills, the bill without a cost and the losses', async () => {
  const user = userEvent.setup();
  const profitReport = vi.fn().mockResolvedValue(byBill);
  const open = vi.fn();
  const fillCosts = vi.fn();
  const csv = captureCsv();
  render(
    <ProfitReport
      api={makeApi({ profitReport })}
      group="BILL"
      onOpenInvoice={open}
      onItemCosts={fillCosts}
    />,
  );
  expect(await screen.findByTestId('profit-total')).toHaveTextContent(
    '₹916.00',
  );
  // It opens with this month, so a big shop does not wait for every bill.
  expect(profitReport).toHaveBeenCalledWith({
    fromDate: '2026-12-01',
    toDate: '2026-12-25',
    group: 'BILL',
  });
  expect(
    screen.getByRole('region', { name: 'Profit totals' }),
  ).toHaveTextContent(
    'Profit₹916.0010.8% of saleSale₹8,500.00Only the counted bills',
  );
  expect(screen.getByTestId('profit-counted')).toHaveTextContent('3 of 4');
  expect(
    screen.getByText('Profit on goods. Shop expenses are not included.'),
  ).toBeVisible();

  // Newest first; an old record has no cost and is not in the list.
  const name = 'Bill wise Profit';
  expect(firstCells(name)).toEqual([4, 3, 2, 1].map((n) => `XL/2026-27/${n}`));
  expect(
    screen.getByText('2 old records not counted: old records have no cost.'),
  ).toBeVisible();
  expect(rows(name)[1]).toHaveTextContent('₹950.00Cost missing——');
  expect(screen.getByTitle('Synthetic Spoon')).toHaveTextContent(
    'Cost missing',
  );
  expect(rows(name)[2]).toHaveTextContent('₹1,560.00-₹60.00-4.0%');
  expect(rows(name)[3]).toHaveTextContent('Estimated₹4,080.00₹720.0015.0%');
  expect(rows(name)[5]).toHaveTextContent(
    'Total (3 bills)₹8,500.00₹7,584.00₹916.0010.8%',
  );

  // The smallest profit first; a bill without a cost stays last both ways.
  await user.click(screen.getByRole('button', { name: 'Sort by Profit' }));
  expect(firstCells(name)).toEqual([3, 1, 2, 4].map((n) => `XL/2026-27/${n}`));
  await user.click(screen.getByRole('button', { name: 'Sort by Profit' }));
  expect(firstCells(name)).toEqual([2, 1, 3, 4].map((n) => `XL/2026-27/${n}`));

  // Oldest first: the bills of one day in the order they were saved.
  await user.click(screen.getByRole('button', { name: 'Sort by Bill date' }));
  expect(firstCells(name)).toEqual([1, 2, 3, 4].map((n) => `XL/2026-27/${n}`));

  await user.click(screen.getByRole('button', { name: 'Export CSV' }));
  const lines = await csv();
  expect(lines[0]).toBe(
    '"Bill date","Bill no.","Party","Sale","Cost","Profit","% of sale","Cost is"',
  );
  expect(lines[4]).toBe(
    '"02/12/2026","XL/2026-27/4","Synthetic Party 4","950.00","","","","Cost missing · Synthetic Spoon"',
  );
  expect(lines[5]).toBe(
    '"Total (3 bills)","","","8500.00","7584.00","916.00","10.8",""',
  );
  expect(lines).toHaveLength(6);

  const show = screen.getByRole('combobox', { name: 'Show' });
  await user.selectOptions(show, 'Loss only');
  expect(firstCells(name)).toEqual(['XL/2026-27/3']);
  expect(rows(name)[2]).toHaveTextContent(
    'Total (1 bill)₹1,500.00₹1,560.00-₹60.00',
  );
  await user.selectOptions(show, 'Cost missing');
  // Nothing is counted here, so there is no total of ₹0.
  expect(rows(name)).toHaveLength(2);
  expect(rows(name)[1]).toHaveTextContent('XL/2026-27/4');
  // Nothing is read again for these.
  expect(profitReport).toHaveBeenCalledOnce();

  await user.click(screen.getByRole('button', { name: 'XL/2026-27/4' }));
  expect(open).toHaveBeenCalledWith('4');
  await user.click(screen.getByRole('button', { name: '1 bill needs a cost' }));
  expect(fillCosts).toHaveBeenCalledOnce();
});

it('shows item wise profit with the period lines and their total', async () => {
  const user = userEvent.setup();
  const csv = captureCsv();
  render(
    <ProfitReport
      api={makeApi({ profitReport: vi.fn().mockResolvedValue(byItem) })}
      group="ITEM"
    />,
  );
  await screen.findByTestId('profit-total');
  const name = 'Item wise Profit';
  // The best item first; one without a counted bill has no amount, not ₹0.
  expect(firstCells(name, 0)).toEqual(
    ['Lid', 'Cup', 'Foil', 'Spoon'].map((item) => `Synthetic ${item}`),
  );
  expect(rows(name)[2]).toHaveTextContent('Synthetic Cup2 of 3₹2,200.00');
  expect(rows(name)[4]).toHaveTextContent(
    'Synthetic Spoon0 of 1—Not counted——',
  );
  expect(
    screen.getByLabelText('Profit after stock and old purchases'),
  ).toHaveTextContent(
    'Profit of all counted bills₹916.00Stock cost adjustments (from purchases)-₹2.00Stock corrections (count, adjust, fix cost)-₹2.60Profit after these₹911.40',
  );
  await user.click(screen.getByRole('button', { name: 'Export CSV' }));
  const lines = await csv();
  expect(lines[lines.length - 1]).toBe(
    '"Profit after these","","","","911.40","",""',
  );
  expect(screen.getByRole('button', { name: 'Print' })).toBeEnabled();
  await user.selectOptions(
    screen.getByRole('combobox', { name: 'Show' }),
    'Not fully counted',
  );
  expect(rows(name)[3]).toHaveTextContent('Total (1 of 2 items)₹2,200.00');
});

it('keeps thousands of bills fast: 50 at a time, all of them in the CSV', async () => {
  const user = userEvent.setup();
  const many: Report = {
    ...totals,
    billCount: 120,
    countedCount: 120,
    needCostCount: 0,
    importedCount: 0,
    rows: [],
    bills: Array.from({ length: 120 }, (_, index) =>
      bill(String(index + 1), '2026-12-02', '100', '90', '10', '10.0'),
    ),
  };
  const profitReport = vi.fn((filter: ProfitFilter) => {
    void filter;
    return Promise.resolve(many);
  });
  const csv = captureCsv();
  render(<ProfitReport api={makeApi({ profitReport })} group="BILL" />);
  await screen.findByTestId('profit-total');
  const name = 'Bill wise Profit';
  expect(firstCells(name)).toHaveLength(50);
  expect(firstCells(name)[0]).toBe('XL/2026-27/120');
  await user.click(screen.getByRole('button', { name: 'Next' }));
  expect(screen.getByText('Page 2 of 3')).toBeVisible();
  expect(firstCells(name)[0]).toBe('XL/2026-27/70');
  // Another order starts at its first page.
  await user.click(screen.getByRole('button', { name: 'Sort by Bill no.' }));
  expect(firstCells(name)[0]).toBe('XL/2026-27/1');
  await user.click(screen.getByRole('button', { name: 'Export CSV' }));
  expect(await csv()).toHaveLength(122);

  // The dates are checked before anything is read.
  await user.selectOptions(screen.getByLabelText('Dates'), 'All dates');
  expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Export CSV' })).toBeDisabled();
  await user.click(screen.getByRole('button', { name: 'Run report' }));
  await waitFor(() =>
    expect(profitReport).toHaveBeenLastCalledWith({
      fromDate: null,
      toDate: null,
      group: 'BILL',
    }),
  );
});
