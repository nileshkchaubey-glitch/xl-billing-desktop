import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { DashboardProjection } from '../../../../../packages/contracts';
import { makeApi } from '../invoice-entry/InvoiceEditor.fixtures';
import { SalesTrend } from './SalesTrend';

async function projection(): Promise<DashboardProjection> {
  const data = await makeApi().dashboard(
    { fromDate: '2026-10-28', toDate: '2026-10-29' },
    null,
  );
  return {
    ...data,
    invoiceCount: 7,
    salesPaise: '17250720',
    series: [
      { date: '2026-10-28', salesPaise: '17250720', invoiceCount: 7 },
      { date: '2026-10-29', salesPaise: '0', invoiceCount: 0 },
    ],
  };
}

describe('SalesTrend interactive exact values', () => {
  it('starts closed, shows exact date, India weekday, INR and native point count on hover, then dismisses on leave', async () => {
    const data = await projection();
    render(<SalesTrend data={data} caption="" onViewBaseline={vi.fn()} />);
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    const point = screen.getByRole('button', { name: /Current 2026-10-28:/ });
    fireEvent.mouseEnter(point);
    const tip = screen.getByRole('tooltip');
    expect(tip).toHaveTextContent('2026-10-28 · Wednesday');
    expect(tip).toHaveTextContent('₹1,72,507.20');
    expect(tip).toHaveTextContent('7 invoices');
    fireEvent.mouseLeave(document.querySelector('.dashboard-chart-frame')!);
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });
  it('exposes real zero on keyboard focus, supports Escape and Enter, and dismisses on blur', async () => {
    render(
      <SalesTrend
        data={await projection()}
        caption=""
        onViewBaseline={vi.fn()}
      />,
    );
    const point = screen.getByRole('button', { name: /Current 2026-10-29:/ });
    act(() => point.focus());
    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      '2026-10-29 · Thursday',
    );
    expect(screen.getByRole('tooltip')).toHaveTextContent('₹0.00');
    expect(screen.getByRole('tooltip')).toHaveTextContent('0 invoices');
    expect(point).toHaveAttribute(
      'aria-describedby',
      screen.getByRole('tooltip').id,
    );
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    await userEvent.keyboard('{Enter}');
    expect(screen.getByRole('tooltip')).toHaveTextContent('0 invoices');
    fireEvent.blur(point);
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });
  it('uses baseline date, amount and count independently, and hides stale tooltip when data changes', async () => {
    const data = await projection();
    data.comparison = {
      baseline: {
        ...data,
        period: { fromDate: '2026-10-21', toDate: '2026-10-22' },
        invoiceCount: 2,
        series: [
          {
            date: '2026-10-21',
            salesPaise: '9007199254740993',
            invoiceCount: 2,
          },
        ],
      },
      salesDeltaPaise: '0',
      paymentsDeltaPaise: '0',
      outstandingDeltaPaise: '0',
      benchmark: null,
    };
    const view = render(
      <SalesTrend data={data} caption="" onViewBaseline={vi.fn()} />,
    );
    fireEvent.mouseEnter(
      screen.getByRole('button', { name: /Baseline 2026-10-21:/ }),
    );
    expect(screen.getByRole('tooltip')).toHaveTextContent(
      '2026-10-21 · Wednesday',
    );
    expect(screen.getByRole('tooltip')).toHaveTextContent(
      '₹9,00,71,99,25,47,409.93',
    );
    expect(screen.getByRole('tooltip')).toHaveTextContent('2 invoices');
    await userEvent.click(
      screen.getByRole('button', { name: 'Show exact chart values' }),
    );
    expect(
      within(
        screen.getByRole('region', { name: 'Exact sales chart values' }),
      ).getAllByRole('columnheader', { name: 'Invoices' }),
    ).toHaveLength(2);
    view.rerender(
      <SalesTrend
        data={{ ...data, comparison: null }}
        caption=""
        onViewBaseline={vi.fn()}
      />,
    );
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });
  it('labels monthly aggregates honestly without inventing a daily date or weekday', async () => {
    const data = await projection();
    data.series = [
      { date: '2026-10', salesPaise: '17250720', invoiceCount: 7 },
    ];
    render(<SalesTrend data={data} caption="" onViewBaseline={vi.fn()} />);
    fireEvent.mouseEnter(
      screen.getByRole('button', { name: /Current 2026-10:/ }),
    );
    expect(screen.getByRole('tooltip')).toHaveTextContent('Month total');
    expect(screen.getByRole('tooltip')).toHaveTextContent('7 invoices');
    expect(screen.getByRole('tooltip')).not.toHaveTextContent('Thursday');
  });
});

it('uses the same exact sales data in the bar chart and the table', async () => {
  const data = await projection();
  const view = render(
    <SalesTrend data={data} caption="" onViewBaseline={vi.fn()} format="Bar" />,
  );
  const bar = screen.getByRole('button', { name: /Current 2026-10-28:/ });
  expect(bar.tagName.toLowerCase()).toBe('rect');
  act(() => bar.focus());
  expect(screen.getByRole('tooltip')).toHaveTextContent('₹1,72,507.20');
  view.rerender(
    <SalesTrend
      data={data}
      caption=""
      onViewBaseline={vi.fn()}
      format="Table"
    />,
  );
  expect(
    screen.queryByRole('button', { name: /Current 2026-10-28:/ }),
  ).toBeNull();
  const values = screen.getByRole('region', {
    name: 'Exact sales chart values',
  });
  expect(within(values).getByText('₹1,72,507.20')).toBeVisible();
  expect(within(values).getByText('₹0.00')).toBeVisible();
  expect(screen.queryByRole('tooltip')).toBeNull();
});
