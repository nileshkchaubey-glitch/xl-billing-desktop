import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type {
  BillingApi,
  StockSummaryRow,
} from '../../../../../packages/contracts';
import { ToastProvider } from '../../components/SaveMessages';
import { todayInIndia } from '../../lib/money';
import { makeApi } from '../invoice-entry/InvoiceEditor.fixtures';
import { shiftDays } from './dashboardPeriod';
import { Home } from './Home';
import { homeActions } from './Home.fixtures';

const today = todayInIndia();
const yesterday = shiftDays(today, -1);

/** Made-up numbers: today differs from yesterday and from the chosen month. */
function dayReads(api: BillingApi) {
  const empty = api.dashboard;
  return vi.fn(async (...[scope, before]: Parameters<typeof empty>) => {
    const result = await empty(scope, before);
    if (scope.fromDate !== today)
      return { ...result, salesPaise: '99900', outstandingPaise: '4200' };
    return {
      ...result,
      salesPaise: '12300',
      invoiceCount: 2,
      paymentsReceivedPaise: '4500',
      // A bill dated later is due now, but was not due on this day.
      outstandingPaise: '67000',
      receivableCount: 2,
      dueNowPaise: '67800',
      dueNowCount: 3,
      comparison: result.comparison && {
        ...result.comparison,
        baseline: {
          ...result.comparison.baseline,
          salesPaise: '11100',
          paymentsReceivedPaise: '2200',
        },
      },
    };
  });
}
const row = (
  itemName: string,
  more: Partial<StockSummaryRow> = {},
): StockSummaryRow => ({
  itemId: itemName,
  itemName,
  unit: 'pcs',
  qtyPrecision: 0,
  active: true,
  qty: '50',
  valuePaise: '1000',
  unitCostMillipaise: '20000',
  minStock: null,
  status: 'OK',
  short: false,
  low: false,
  costMissing: false,
  ...more,
});
const stock = (rows: StockSummaryRow[]) =>
  vi.fn().mockResolvedValue({
    startDate: '2026-04-01',
    asOfDate: null,
    rows,
    totalValuePaise: '6710000',
    shortCount: 0,
    lowCount: 0,
    costMissingCount: 0,
  });
const payNow = {
  stockStarted: true,
  stockValuePaise: '0',
  shortCount: 0,
  lowCount: 0,
  costMissingCount: 0,
  toPayPaise: '8000000',
  suppliersToPay: 2,
};
function show(api: BillingApi) {
  const actions = homeActions();
  const month = {
    preset: 'Previous month' as const,
    fromDate: '2026-09-01',
    toDate: '2026-09-30',
  };
  render(
    <ToastProvider>
      <Home
        api={api}
        parties={[]}
        selection={month}
        onSelection={vi.fn()}
        comparisonSelection={{ mode: 'Off', custom: null }}
        onComparison={vi.fn()}
        {...actions}
      />
    </ToastProvider>,
  );
  return { user: userEvent.setup(), ...actions };
}
const stockPart = () => screen.getByRole('region', { name: 'Stock' });

describe('the four cards of now', () => {
  it('shows today with yesterday, whatever period is chosen below', async () => {
    const api = makeApi({
      stockPurchaseOverview: vi.fn().mockResolvedValue(payNow),
    });
    api.dashboard = dayReads(api);
    show(api);
    expect(await screen.findByText('₹123.00')).toBe(
      screen.getByTestId('home-sale-today'),
    );
    expect(api.dashboard).toHaveBeenCalledWith(
      { fromDate: today, toDate: today },
      { fromDate: yesterday, toDate: yesterday },
    );
    const cards = screen.getByRole('region', { name: 'Today and now' });
    expect(cards).toHaveTextContent('2 bills · Yesterday ₹111.00');
    expect(screen.getByTestId('home-received-today')).toHaveTextContent(
      '₹45.00',
    );
    expect(cards).toHaveTextContent('Yesterday ₹22.00');
    expect(screen.getByTestId('dashboard-outstanding')).toHaveTextContent(
      '₹678.00',
    );
    expect(cards).toHaveTextContent('3 open dues');
    expect(await screen.findByText('₹80,000.00')).toBe(
      screen.getByTestId('dashboard-to-pay'),
    );
    expect(cards).toHaveTextContent('2 suppliers');
    // The chosen month keeps its own numbers, with the due of its last day.
    expect(await screen.findByTestId('dashboard-sales')).toHaveTextContent(
      '₹999.00',
    );
    expect(screen.getByText('To receive on 30/09/2026')).toBeVisible();
    expect(screen.getByTestId('home-receive-then')).toHaveTextContent('₹42.00');
  });
  it('opens the page of each card', async () => {
    const { user, ...actions } = show(makeApi());
    await user.click(screen.getByRole('button', { name: /^Sale today/ }));
    expect(actions.onViewInvoices).toHaveBeenCalledWith({
      fromDate: today,
      toDate: today,
    });
    await user.click(
      screen.getByRole('button', { name: /^Money received today/ }),
    );
    expect(actions.onReceivePayment).toHaveBeenCalledOnce();
    await user.click(screen.getByRole('button', { name: /^To receive/ }));
    expect(actions.onPendingPayments).toHaveBeenCalledOnce();
    await user.click(screen.getByRole('button', { name: /^To pay/ }));
    expect(actions.onPayments).toHaveBeenCalledOnce();
  });
  it('keeps the rest of Home when the numbers of today fail, and loads them again', async () => {
    const api = makeApi({
      stockPurchaseOverview: vi.fn().mockRejectedValue(new Error('Busy')),
    });
    const good = dayReads(api);
    let broken = true;
    api.dashboard = vi.fn(async (...scope: Parameters<typeof good>) => {
      if (scope[0].fromDate === today && broken) throw new Error('Synthetic');
      return good(...scope);
    });
    const { user } = show(api);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Could not load today's numbers. Synthetic",
    );
    expect(await screen.findByTestId('dashboard-sales')).toHaveTextContent(
      '₹999.00',
    );
    expect(screen.getByTestId('home-sale-today')).toHaveTextContent('—');
    expect(screen.getByTestId('dashboard-to-pay')).toHaveTextContent('—');
    expect(screen.getByText('Could not load')).toBeVisible();
    broken = false;
    await user.click(screen.getByRole('button', { name: 'Load today again' }));
    await waitFor(() =>
      expect(screen.getByTestId('home-sale-today')).toHaveTextContent(
        '₹123.00',
      ),
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
  it('keeps the rest of Home when the stock read fails, and loads it again', async () => {
    const api = makeApi({
      stockPurchaseOverview: vi.fn().mockRejectedValue(new Error('Busy')),
      stockSummary: vi
        .fn()
        .mockRejectedValueOnce(new Error('Synthetic stock problem'))
        .mockImplementation(stock([])),
    });
    api.dashboard = dayReads(api);
    const { user } = show(api);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not load the stock. Synthetic stock problem',
    );
    expect(await screen.findByTestId('dashboard-sales')).toHaveTextContent(
      '₹999.00',
    );
    await waitFor(() =>
      expect(screen.getByTestId('home-sale-today')).toHaveTextContent(
        '₹123.00',
      ),
    );
    expect(screen.getByTestId('dashboard-to-pay')).toHaveTextContent('—');
    expect(screen.getByText('Could not load')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Load stock again' }));
    expect(await screen.findByText('All items OK')).toBeVisible();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('Planner on Home', () => {
  it('reads after the numbers of today, and hides nothing when it fails', async () => {
    const api = makeApi({
      listPlannerLines: vi.fn().mockRejectedValue(new Error('Synthetic')),
    });
    let answer = () => {};
    const good = dayReads(api);
    api.dashboard = vi.fn(async (...scope: Parameters<typeof good>) => {
      if (scope[0].fromDate === today)
        await new Promise<void>((resolve) => (answer = resolve));
      return good(...scope);
    });
    show(api);
    expect(await screen.findByTestId('dashboard-sales')).toHaveTextContent(
      '₹999.00',
    );
    expect(api.listPlannerLines).not.toHaveBeenCalled();
    answer();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not load the planner. Synthetic',
    );
    expect(api.listPlannerLines).toHaveBeenCalledExactlyOnceWith(today);
    expect(screen.getByTestId('home-sale-today')).toHaveTextContent('₹123.00');
  });
});

describe('Stock on Home', () => {
  it('lists what to buy again, worst first, and leaves out the rest', async () => {
    const rows = [
      row('Cost item', { costMissing: true }),
      row('Low item', { low: true, qty: '8', minStock: '20' }),
      row('Fine item'),
      row('Old item', { short: true, active: false }),
      row('Short item', { short: true, qty: '-12', minStock: '30' }),
      row('Low item 2', { low: true }),
      row('Low item 3', { low: true }),
    ];
    const { user, onStockReport, onNewPurchase, onItemCosts } = show(
      makeApi({ stockSummary: stock(rows) }),
    );
    expect(
      await screen.findByTestId('dashboard-stock-value'),
    ).toHaveTextContent('₹67,100.00');
    const listed = within(stockPart()).getAllByRole('listitem');
    expect(listed.map((one) => one.textContent)).toEqual([
      'Short item−12 pcs · min 30Short',
      'Low item8 pcs · min 20Low',
      'Low item 250 pcsLow',
      'Low item 350 pcsLow',
    ]);
    await user.click(screen.getByRole('button', { name: 'See 1 more item' }));
    expect(onStockReport).toHaveBeenCalledWith(true);
    await user.click(screen.getByRole('button', { name: 'New Purchase' }));
    expect(onNewPurchase).toHaveBeenCalledOnce();
    await user.click(screen.getByRole('button', { name: 'Fill costs' }));
    expect(onItemCosts).toHaveBeenCalledOnce();
  });
  it('asks for Opening stock before stock is started', async () => {
    const { user, onOpeningStock } = show(makeApi());
    await user.click(
      await screen.findByRole('button', { name: 'Start stock' }),
    );
    expect(onOpeningStock).toHaveBeenCalledOnce();
    expect(
      screen.queryByTestId('dashboard-stock-value'),
    ).not.toBeInTheDocument();
  });
});
