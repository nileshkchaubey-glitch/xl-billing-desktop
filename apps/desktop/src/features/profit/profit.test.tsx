import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import type {
  BillingApi,
  BillProfit,
  Invoice,
  InvoiceProfit,
  InvoiceSummary,
  ProfitLine,
  ProfitReport,
} from '../../../../../packages/contracts';
import { ToastProvider } from '../../components/SaveMessages';
import { displayDate, todayInIndia } from '../../lib/money';
import { item, makeApi, record } from '../invoice-entry/InvoiceEditor.fixtures';
import { InvoiceDetail } from '../invoices/InvoiceDetail';
import { SalesRegister } from '../sales/SalesRegister';

// Profit on a saved bill and in the Sale list (#104): only while the eye is
// open, and never on paper or in a file. Amounts are the approved example.

const bill = (over: Partial<BillProfit> = {}): BillProfit => ({
  invoiceId: record.id,
  invoiceNumber: record.invoiceNumber,
  invoiceDate: record.invoiceDate,
  partyId: record.partyId,
  partyName: record.partyName,
  status: 'EXACT',
  salePaise: '220000',
  costPaise: '194400',
  profitPaise: '25600',
  percentOfSale: '11.6',
  missingItems: [],
  ...over,
});
const line = (over: Partial<ProfitLine>): ProfitLine => ({
  itemId: item.id,
  itemName: 'Synthetic Cup',
  unit: 'pcs',
  finalQty: '500',
  amountPaise: '62500',
  discountSharePaise: '979',
  salePaise: '61521',
  status: 'EXACT',
  source: 'STOCK',
  unitCostMillipaise: '108000',
  costPaise: '54000',
  profitPaise: '7521',
  ...over,
});
const threeLines: InvoiceProfit = {
  bill: bill(),
  lines: [
    line({}),
    line({
      itemId: 'foil',
      itemName: 'Synthetic Foil',
      finalQty: '100',
      amountPaise: '21000',
      discountSharePaise: '329',
      unitCostMillipaise: '224000',
      costPaise: '22400',
      profitPaise: '-1729',
    }),
    line({
      itemId: 'bag',
      itemName: 'Synthetic Bag',
      finalQty: '10',
      amountPaise: '140000',
      discountSharePaise: '2192',
      unitCostMillipaise: '11800000',
      costPaise: '118000',
      profitPaise: '19808',
    }),
  ],
};
const invoice: Invoice = {
  ...record,
  subtotalPaise: '223500',
  discountPaise: '3500',
  totalPaise: '220000',
  balancePaise: '220000',
};

const PROFIT_KEY = '{Alt>}p{/Alt}';
const eye = () => screen.getByRole('button', { name: /^(Show|Hide) profit/ });

function openBill(
  profit: InvoiceProfit = threeLines,
  shown: Invoice = invoice,
  onSetCost = vi.fn(),
) {
  const invoiceProfit = vi
    .fn<BillingApi['invoiceProfit']>()
    .mockResolvedValue(profit);
  const page = (current: Invoice) => (
    <ToastProvider>
      <InvoiceDetail
        api={makeApi({ invoiceProfit })}
        invoice={current}
        items={[item]}
        onChanged={vi.fn()}
        autoPrint={false}
        onNew={vi.fn()}
        onSales={vi.fn()}
        onPrintDone={vi.fn()}
        onSetCost={onSetCost}
      />
    </ToastProvider>
  );
  const view = render(page(shown));
  return {
    invoiceProfit,
    onSetCost,
    open: (next: Invoice) => view.rerender(page(next)),
  };
}

it('keeps profit hidden and asks Rust nothing until Alt+P, then explains it', async () => {
  const user = userEvent.setup();
  const { invoiceProfit } = openBill();
  expect(eye()).toHaveTextContent('Show profit');
  expect(screen.queryByRole('region', { name: 'Profit' })).toBeNull();
  expect(invoiceProfit).not.toHaveBeenCalled();

  await user.keyboard(PROFIT_KEY);
  const panel = await screen.findByRole('region', { name: 'Profit' });
  expect(await within(panel).findByText('₹256.00')).toBeVisible();
  expect(panel).toHaveTextContent('11.6% of sale');
  expect(invoiceProfit).toHaveBeenCalledExactlyOnceWith(record.id);

  await user.click(within(panel).getByRole('button', { name: /Explain/ }));
  const rows = within(panel)
    .getAllByRole('row')
    .map((row) =>
      Array.from(row.children, (cell) => cell.textContent).join(' | '),
    );
  expect(rows).toEqual([
    'Item | Sale | Discount share | Qty × cost | Profit',
    'Synthetic Cup | ₹625.00 | -₹9.79 | 500 × ₹1.08 = ₹540.00 | ₹75.21',
    'Synthetic Foil | ₹210.00 | -₹3.29 | 100 × ₹2.24 = ₹224.00 | -₹17.29',
    'Synthetic Bag | ₹1,400.00 | -₹21.92 | 10 × ₹118.00 = ₹1,180.00 | ₹198.08',
    'Total | ₹2,235.00 | -₹35.00 | ₹1,944.00 | ₹256.00',
  ]);

  await user.keyboard(PROFIT_KEY);
  expect(screen.queryByRole('region', { name: 'Profit' })).toBeNull();
  expect(document.body).not.toHaveTextContent('₹256.00');
});

it('puts profit in no part of the page that is printed', async () => {
  const user = userEvent.setup();
  openBill();
  await user.click(eye());
  await user.click(await screen.findByRole('button', { name: /Explain/ }));
  const paper = document.body.cloneNode(true) as HTMLElement;
  paper.querySelectorAll('.no-print').forEach((part) => part.remove());
  expect(paper).toHaveTextContent(record.invoiceNumber);
  expect(paper.textContent).not.toMatch(/profit|cost|₹256\.00|₹1,944\.00/i);
});

it('hides profit again on another bill, and on the first one after it', async () => {
  const user = userEvent.setup();
  const { invoiceProfit, open } = openBill();
  await user.click(eye());
  await screen.findByText('₹256.00');
  open({ ...invoice, id: 'inv2', invoiceNumber: 'XL/2026-27/0002' });
  expect(eye()).toHaveTextContent('Show profit');
  open(invoice);
  expect(eye()).toHaveTextContent('Show profit');
  expect(screen.queryByRole('region', { name: 'Profit' })).toBeNull();
  expect(invoiceProfit).toHaveBeenCalledOnce();
});

it('says which item has no cost and opens Item costs with it', async () => {
  const user = userEvent.setup();
  const { onSetCost } = openBill({
    bill: bill({
      status: 'MISSING',
      costPaise: null,
      profitPaise: null,
      percentOfSale: null,
      // The name on the bill; the item was renamed since.
      missingItems: [{ itemId: item.id, itemName: 'Old name' }],
    }),
    lines: [
      line({
        status: 'MISSING',
        source: null,
        unitCostMillipaise: null,
        costPaise: null,
        profitPaise: null,
      }),
    ],
  });
  await user.click(eye());
  const panel = await screen.findByRole('region', { name: 'Profit' });
  expect(await within(panel).findByText('Cost missing')).toBeVisible();
  expect(panel).toHaveTextContent('1 item has no cost: Old name.');
  expect(panel).not.toHaveTextContent('% of sale');
  await user.click(within(panel).getByRole('button', { name: 'Set cost' }));
  expect(onSetCost).toHaveBeenCalledWith(item.name);
});

it('says why a profit is Estimated', async () => {
  const user = userEvent.setup();
  openBill({
    bill: bill({ status: 'ESTIMATED' }),
    lines: [
      line({ status: 'ESTIMATED', source: 'LAST_BUY' }),
      line({ status: 'ESTIMATED', source: 'LAST_BUY' }),
      line({ itemId: 'foil', status: 'ESTIMATED', source: 'TYPED' }),
      line({ itemId: 'bag' }),
    ],
  });
  await user.click(eye());
  expect(
    await screen.findByText(
      '1 item used the last buy cost, 1 item used the cost typed in Item costs.',
    ),
  ).toBeVisible();
  expect(screen.getByText('Estimated')).toBeVisible();
});

it.each([
  ['CANCELLED', 'A cancelled bill has no profit.'],
  [
    'IMPORTED',
    'This bill came from your old app without costs, so it has no profit.',
  ],
] as const)('a %s bill has no profit', async (status, text) => {
  const user = userEvent.setup();
  openBill({
    bill: bill({ status, costPaise: null, profitPaise: null }),
    lines: [],
  });
  await user.click(eye());
  expect(await screen.findByText(text)).toBeVisible();
  expect(screen.queryByRole('button', { name: /Explain/ })).toBeNull();
});

// ---------------------------------------------------------------- Sale list

const summary = (
  id: string,
  over: Partial<InvoiceSummary> = {},
): InvoiceSummary => ({
  ...record,
  id,
  invoiceNumber: `BILL-${id}`,
  invoiceDate: todayInIndia(),
  imported: false,
  ...over,
});
const invoices = [
  summary('good'),
  summary('loss'),
  summary('missing'),
  summary('cancelled', { status: 'CANCELLED', balancePaise: '0' }),
  summary('old', { imported: true, invoiceDate: '2026-04-02' }),
];
const report = {
  bills: [
    bill({ invoiceId: 'good' }),
    bill({ invoiceId: 'loss', status: 'ESTIMATED', profitPaise: '-6200' }),
    bill({ invoiceId: 'missing', status: 'MISSING', profitPaise: null }),
    bill({ invoiceId: 'old', status: 'IMPORTED', profitPaise: null }),
  ],
} as ProfitReport;

function openList(
  profitReport = vi.fn<BillingApi['profitReport']>().mockResolvedValue(report),
) {
  const api = makeApi({ profitReport });
  const view = render(
    <SalesRegister
      api={api}
      invoices={invoices}
      search=""
      onSearch={vi.fn()}
      onNewSale={vi.fn()}
      onOpenInvoice={vi.fn()}
    />,
  );
  return { api, profitReport, view };
}
const cellOf = (id: string) => {
  const heads = screen
    .getAllByRole('columnheader')
    .map((head) => head.textContent);
  const row = screen
    .getByRole('button', { name: `Open invoice BILL-${id}` })
    .closest('tr')!;
  return row.children[heads.indexOf('Profit')].textContent;
};
const profitHead = () => screen.queryByRole('columnheader', { name: 'Profit' });

it('adds a Profit column to the Sale list only while the eye is open', async () => {
  const user = userEvent.setup();
  const { profitReport, view } = openList();
  expect(profitHead()).toBeNull();
  expect(profitReport).not.toHaveBeenCalled();

  await user.keyboard(PROFIT_KEY);
  expect(profitHead()).toBeVisible();
  expect(profitReport).toHaveBeenCalledExactlyOnceWith({
    fromDate: null,
    toDate: null,
    group: 'BILL',
  });
  await waitFor(() => expect(cellOf('good')).toBe('₹256.00'));
  expect(cellOf('loss')).toBe('Estimated-₹62.00');
  expect(cellOf('missing')).toBe('Cost missing');
  expect(cellOf('cancelled')).toBe('—');
  expect(cellOf('old')).toBe('—');
  expect(
    screen.getByText('Profit: 2 of 3 bills counted · 1 bill needs a cost'),
  ).toBeVisible();
  const total = document.querySelector('tfoot tr')!;
  expect(total).toHaveTextContent('₹194.00');

  // Only the dates of the list are asked.
  await user.selectOptions(
    screen.getByRole('combobox', { name: 'Invoice date range' }),
    'Today',
  );
  expect(profitReport).toHaveBeenLastCalledWith({
    fromDate: todayInIndia(),
    toDate: todayInIndia(),
    group: 'BILL',
  });

  await user.keyboard(PROFIT_KEY);
  expect(profitHead()).toBeNull();
  expect(document.body).not.toHaveTextContent('₹256.00');

  // Leaving the page with the eye open hides it too.
  await user.keyboard(PROFIT_KEY);
  await waitFor(() => expect(cellOf('good')).toBe('₹256.00'));
  view.unmount();
  openList();
  expect(profitHead()).toBeNull();
});

it('a late answer does not open a closed eye, and an error closes it', async () => {
  const user = userEvent.setup();
  let answer!: (value: ProfitReport) => void;
  const profitReport = vi
    .fn<BillingApi['profitReport']>()
    .mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)))
    .mockRejectedValueOnce(new Error('Synthetic read problem'));
  openList(profitReport);
  await user.click(eye());
  expect(cellOf('good')).toBe('…');
  await user.click(eye());
  await act(async () => answer(report));
  expect(profitHead()).toBeNull();
  expect(document.body).not.toHaveTextContent('₹256.00');

  await user.click(eye());
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Synthetic read problem',
  );
  expect(profitHead()).toBeNull();
  expect(eye()).toHaveTextContent('Show profit');
});

it('saves no column width while profit takes its room', async () => {
  const user = userEvent.setup();
  const { api } = openList();
  const handle = screen.getByRole('separator', {
    name: 'Resize Party column',
  });
  await waitFor(() => expect(handle).toHaveAttribute('aria-disabled', 'false'));
  await user.click(eye());
  await waitFor(() => expect(cellOf('good')).toBe('₹256.00'));
  expect(handle).toHaveAttribute('aria-disabled', 'true');
  handle.focus();
  await user.keyboard('{ArrowRight}');
  expect(api.savePreferences).not.toHaveBeenCalled();
  expect(
    screen.queryByRole('separator', { name: 'Resize Profit column' }),
  ).toBeNull();
});

const createObjectURL = URL.createObjectURL;
afterEach(() => {
  URL.createObjectURL = createObjectURL;
  vi.restoreAllMocks();
});

it('leaves profit out of the CSV and the printed list with the eye open', async () => {
  const user = userEvent.setup();
  const files: Blob[] = [];
  URL.createObjectURL = (file) => {
    files.push(file as Blob);
    return 'blob:profit';
  };
  URL.revokeObjectURL = () => undefined;
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(
    () => undefined,
  );
  let paper = '';
  vi.spyOn(window, 'print').mockImplementation(() => {
    const copy = document.body.cloneNode(true) as HTMLElement;
    copy.querySelectorAll('.no-print').forEach((part) => part.remove());
    paper = copy.textContent ?? '';
  });
  openList();
  await user.click(eye());
  await waitFor(() => expect(cellOf('good')).toBe('₹256.00'));

  await user.click(screen.getByRole('button', { name: /Export CSV/ }));
  const csv = await new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.readAsText(files[0]);
  });
  expect(csv).toContain('BILL-good');
  expect(csv).toContain(displayDate(todayInIndia()));
  expect(csv).not.toMatch(/profit|cost|256\.00|62\.00|194\.00/i);

  await user.click(screen.getByRole('button', { name: /^Print$/ }));
  await waitFor(() => expect(paper).toContain('BILL-good'));
  expect(paper).not.toMatch(/profit|cost|₹256\.00|₹62\.00|₹194\.00/i);
});
