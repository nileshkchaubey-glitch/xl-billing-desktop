import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  BillingApi,
  DashboardPeriod,
  DashboardProjection,
  DashboardSnapshot,
} from '../../../../../packages/contracts';
import { makeApi } from '../invoice-entry/InvoiceEditor.fixtures';
import { Home } from './Home';
import { homeActions, periodOnly } from './Home.fixtures';
import {
  comparisonPeriod,
  defaultComparison,
  presetPeriod,
  shiftDays,
  type ComparisonSelection,
} from './dashboardPeriod';
import { alignedSeries } from './SalesTrend';
import { SalesBenchmark } from './SalesBenchmark';

const week = presetPeriod('This week', '2026-10-21');
const lastWeek = comparisonPeriod(week, defaultComparison)!;
function snapshot(
  period: DashboardPeriod,
  salesPaise: string,
): DashboardSnapshot {
  return {
    period,
    salesPaise,
    invoiceCount: 1,
    receiptsPaise: '0',
    reversalsPaise: '0',
    paymentsReceivedPaise: '0',
    nonCashDiscountsPaise: '0',
    outstandingPaise: '100000',
    receivableCount: 1,
    series: [{ date: period.fromDate, invoiceCount: 1, salesPaise }],
    recentInvoices: [],
  };
}
function projection(
  period: DashboardPeriod = week,
  baseline: DashboardPeriod | null = lastWeek,
): DashboardProjection {
  return {
    ...snapshot(period, '24000'),
    dueNowPaise: '130000',
    dueNowCount: 2,
    comparison: baseline
      ? {
          baseline: snapshot(baseline, '100000'),
          salesDeltaPaise: '-76000',
          paymentsDeltaPaise: '0',
          outstandingDeltaPaise: '0',
          benchmark: {
            achievedPercent: '24',
            remainingPercent: '76',
            exceededPercent: '0',
            remainingPaise: '76000',
            state: 'PROGRESS',
          },
        }
      : null,
  };
}
function setup(api: BillingApi) {
  const actions = homeActions();
  const shared = { ...api, dashboard: periodOnly(api.dashboard) };
  function Subject() {
    const [selection, onSelection] = useState(week);
    const [comparisonSelection, onComparison] =
      useState<ComparisonSelection>(defaultComparison);
    return (
      <Home
        parties={[]}
        {...{
          ...actions,
          api: shared,
          selection,
          onSelection,
          comparisonSelection,
          onComparison,
        }}
      />
    );
  }
  const { unmount } = render(<Subject />);
  return { user: userEvent.setup(), unmount, ...actions };
}

/** Only the date is made up, so waiting in the tests works as usual. */
function setToday(date: string) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${date}T10:00:00+05:30`));
}
afterEach(() => vi.useRealTimers());

describe('Dashboard full-period comparison', () => {
  it('requests Monday-to-Wednesday against complete prior Monday-Sunday, then handles Off and custom Apply/Cancel', async () => {
    setToday('2026-10-21');
    const api = makeApi({
      dashboard: vi
        .fn()
        .mockImplementation(async (period, baseline) =>
          projection(period, baseline),
        ),
    });
    const { user, onViewInvoices } = setup(api);
    await screen.findByRole('progressbar');
    expect(api.dashboard).toHaveBeenCalledWith(
      { fromDate: '2026-10-19', toDate: '2026-10-21' },
      { fromDate: '2026-10-12', toDate: '2026-10-18' },
    );
    expect(
      screen.getByText(/This week so far vs full last week/),
    ).toHaveTextContent('3 days vs 7 days');
    expect(screen.getByRole('progressbar')).toHaveAccessibleName(
      "Last week's sales benchmark",
    );
    expect(
      screen.getByText('24% of last week. ₹760.00 more to match it.'),
    ).toBeVisible();
    expect(screen.queryByText(/24% more/)).not.toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Compare with'), 'Off');
    await waitFor(() =>
      expect(screen.queryByRole('progressbar')).not.toBeInTheDocument(),
    );
    expect(api.dashboard).toHaveBeenLastCalledWith(
      { fromDate: week.fromDate, toDate: week.toDate },
      null,
    );
    expect(screen.queryByText(/Compared with/)).not.toBeInTheDocument();
    const count = vi.mocked(api.dashboard).mock.calls.length;
    await user.selectOptions(
      screen.getByLabelText('Compare with'),
      'Custom range',
    );
    fireEvent.change(screen.getByLabelText('Comparison From'), {
      target: { value: '2026-11-01' },
    });
    fireEvent.change(screen.getByLabelText('Comparison To'), {
      target: { value: '2026-10-01' },
    });
    await user.click(screen.getByRole('button', { name: 'Apply comparison' }));
    expect(screen.getByText(/From date must be/)).toBeVisible();
    expect(api.dashboard).toHaveBeenCalledTimes(count);
    await user.click(screen.getByRole('button', { name: 'Cancel comparison' }));
    expect(screen.getByLabelText('Compare with')).toHaveValue('Off');
    await user.selectOptions(
      screen.getByLabelText('Compare with'),
      'Custom range',
    );
    fireEvent.change(screen.getByLabelText('Comparison From'), {
      target: { value: '2026-01-01' },
    });
    fireEvent.change(screen.getByLabelText('Comparison To'), {
      target: { value: '2026-01-31' },
    });
    await user.click(screen.getByRole('button', { name: 'Apply comparison' }));
    await screen.findByRole('progressbar');
    expect(
      screen.getByText(/Selected period vs comparison period/),
    ).toHaveTextContent('3 days vs 31 days');
    await user.click(screen.getByRole('button', { name: 'Compare periods' }));
    await user.click(
      screen.getByRole('button', { name: 'See bills of the time before' }),
    );
    expect(onViewInvoices).toHaveBeenCalledWith({
      fromDate: '2026-01-01',
      toDate: '2026-01-31',
    });
    expect(api.createInvoice).not.toHaveBeenCalled();
    expect(api.createPayment).not.toHaveBeenCalled();
  });
  it('shows a red or green change only when the period is over', async () => {
    const api = makeApi({
      dashboard: vi
        .fn()
        .mockImplementation(async (period, baseline) =>
          projection(period, baseline),
        ),
    });
    const panel = () => screen.getByRole('region', { name: 'This week' });
    setToday('2026-10-21');
    const { user, unmount } = setup(api);
    await screen.findByRole('progressbar');
    expect(panel()).toHaveTextContent('Last week ₹1,000.00');
    expect(panel()).not.toHaveTextContent(/[▲▼]/);
    expect(screen.queryByTestId('home-receive-then')).toBeNull();
    // It still runs, so it owes what is due now, as the card on top.
    const dues = () => screen.getByRole('row', { name: /^To receive/ });
    await user.click(screen.getByRole('button', { name: 'Compare periods' }));
    expect(dues()).toHaveTextContent('₹1,300.00₹1,000.00');
    expect(screen.getByRole('row', { name: /^Open dues/ })).toHaveTextContent(
      'Open dues21',
    );
    unmount();
    setToday('2026-10-22');
    const over = setup(api);
    expect(await screen.findByTestId('home-receive-then')).toHaveTextContent(
      '₹1,000.00',
    );
    expect(panel()).toHaveTextContent('▼ -76%');
    expect(panel()).toHaveTextContent('To receive on 21/10/2026');
    expect(screen.queryByRole('progressbar')).toBeNull();
    await over.user.click(
      screen.getByRole('button', { name: 'Compare periods' }),
    );
    expect(dues()).toHaveTextContent('₹1,000.00₹1,000.00');
  });
  it('invalidates a late response when only comparison scope changes', async () => {
    let first: (result: DashboardProjection) => void = () => undefined;
    const api = makeApi({
      dashboard: vi
        .fn()
        .mockImplementationOnce(
          () =>
            new Promise<DashboardProjection>((resolve) => {
              first = resolve;
            }),
        )
        .mockImplementation(async (period, baseline) => ({
          ...projection(period, baseline),
          salesPaise: '33000',
        })),
    });
    const { user } = setup(api);
    await user.selectOptions(
      screen.getByLabelText('Compare with'),
      'Same period last year',
    );
    await waitFor(() =>
      expect(screen.getByTestId('dashboard-sales')).toHaveTextContent(
        '₹330.00',
      ),
    );
    expect(api.dashboard).toHaveBeenLastCalledWith(
      { fromDate: week.fromDate, toDate: week.toDate },
      { fromDate: '2025-10-19', toDate: '2025-10-21' },
    );
    await act(async () => first(projection()));
    expect(screen.getByTestId('dashboard-sales')).toHaveTextContent('₹330.00');
    expect(screen.getByTestId('dashboard-baseline-period')).toHaveTextContent(
      '2025',
    );
  });
  it('discards old-workspace results after the API context changes', async () => {
    let late: (result: DashboardProjection) => void = () => undefined;
    const firstApi = makeApi({
      dashboard: vi.fn().mockImplementation(
        () =>
          new Promise<DashboardProjection>((resolve) => {
            late = resolve;
          }),
      ),
    });
    const nextApi = makeApi({
      dashboard: vi
        .fn()
        .mockResolvedValue({ ...projection(), salesPaise: '88000' }),
    });
    const props = {
      parties: [],
      ...homeActions(),
      selection: week,
      onSelection: vi.fn(),
      comparisonSelection: defaultComparison,
      onComparison: vi.fn(),
    };
    const view = render(<Home {...props} api={firstApi} />);
    view.rerender(<Home {...props} api={nextApi} />);
    await waitFor(() =>
      expect(screen.getByTestId('dashboard-sales')).toHaveTextContent(
        '₹880.00',
      ),
    );
    await act(async () => late(projection()));
    expect(screen.getByTestId('dashboard-sales')).toHaveTextContent('₹880.00');
  });
  it('leaves four unelapsed current days missing on a seven-day benchmark chart', () => {
    const data = projection();
    data.series = ['8000', '8000', '8000'].map((salesPaise, index) => ({
      date: shiftDays(week.fromDate, index),
      invoiceCount: 1,
      salesPaise,
    }));
    data.comparison!.baseline.series = [
      '10000',
      '10000',
      '10000',
      '10000',
      '10000',
      '10000',
      '40000',
    ].map((salesPaise, index) => ({
      date: shiftDays(lastWeek.fromDate, index),
      invoiceCount: 1,
      salesPaise,
    }));
    const aligned = alignedSeries(data);
    expect(aligned).toHaveLength(7);
    expect(
      aligned
        .slice(3)
        .every((point) => point.current === null && point.baseline !== null),
    ).toBe(true);
    expect(aligned.filter((point) => point.current !== null)).toHaveLength(3);
  });
});

describe('sales benchmark wording and accessible progress', () => {
  it.each([
    ['100', '0', '0', '0', 'MATCHED', 'Comparison total matched'],
    ['112', '0', '12', '0', 'EXCEEDED', "Last week's total exceeded by 12%"],
    ['24', '76', '0', '76000', 'PROGRESS', '76% · ₹760.00 remaining'],
  ] as const)(
    'renders %s%% achievement honestly',
    (
      achievedPercent,
      remainingPercent,
      exceededPercent,
      remainingPaise,
      state,
      expected,
    ) => {
      const comparison = projection().comparison!;
      comparison.benchmark = {
        achievedPercent,
        remainingPercent,
        exceededPercent,
        remainingPaise,
        state,
      };
      render(
        <SalesBenchmark
          comparison={comparison}
          title="Last week's sales benchmark"
        />,
      );
      expect(screen.getByRole('progressbar')).toHaveAttribute(
        'aria-valuetext',
        expect.stringContaining(`${achievedPercent}%`),
      );
      expect(screen.getByRole('progressbar')).toHaveAttribute(
        'value',
        String(Math.min(100, Number(achievedPercent))),
      );
      expect(
        screen.getByText(
          new RegExp(expected.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')),
        ),
      ).toBeInTheDocument();
      expect(screen.queryByText(/-.*remaining/)).not.toBeInTheDocument();
    },
  );
  it('shows no invented percentage or progress for a zero baseline', () => {
    const comparison = projection().comparison!;
    comparison.benchmark = null;
    comparison.baseline.salesPaise = '0';
    render(
      <SalesBenchmark
        comparison={comparison}
        title="Last week's sales benchmark"
      />,
    );
    expect(
      screen.getByText('No sales benchmark last week'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(screen.queryByText(/100%|NaN|Infinity/)).not.toBeInTheDocument();
  });
});
