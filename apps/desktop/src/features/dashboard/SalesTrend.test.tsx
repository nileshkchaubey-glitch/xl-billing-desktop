import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DashboardProjection } from '../../../../../packages/contracts';
import { makeApi } from '../invoice-entry/InvoiceEditor.fixtures';
import { shiftDays } from './dashboardPeriod';
import type { TrendFormat } from './dashboardView';
import { SalesTrend } from './SalesTrend';

const names = { now: 'This week', before: 'Last week' };
/** Monday to Wednesday against a full week. Tuesday has no sale. */
async function projection(): Promise<DashboardProjection> {
  const data = await makeApi().dashboard(
    { fromDate: '2026-10-26', toDate: '2026-10-28' },
    { fromDate: '2026-10-19', toDate: '2026-10-25' },
  );
  const series = (from: string, sales: string[]) =>
    sales.map((salesPaise, index) => ({
      date: shiftDays(from, index),
      salesPaise,
      invoiceCount: salesPaise === '0' ? 0 : 7,
    }));
  data.series = series('2026-10-26', ['17250720', '0', '9900000']);
  data.comparison!.baseline.series = series('2026-10-19', [
    '9007199',
    ...Array<string>(6).fill('5000000'),
  ]);
  return data;
}
function show(data: DashboardProjection, format: TrendFormat = 'Bar') {
  const onFormat = vi.fn();
  const view = render(
    <SalesTrend
      data={data}
      names={names}
      caption="3 days vs 7 days"
      format={format}
      onFormat={onFormat}
    />,
  );
  return { ...view, onFormat, user: userEvent.setup() };
}
const chart = () => screen.getByRole('group', { name: /^Sales trend/ });
const bars = () => within(chart()).getAllByRole('button');
const readout = () => screen.getByTestId('home-chart-readout');
afterEach(() => vi.useRealTimers());

describe('Sales trend', () => {
  it('says the best day, and the exact numbers of the day under the mouse', async () => {
    show(await projection());
    expect(readout()).toHaveTextContent('Best day: 26 Oct, ₹1,72,507.20');
    fireEvent.mouseEnter(bars()[0]);
    expect(readout()).toHaveTextContent(
      '26/10/2026: ₹1,72,507.20 · 7 bills · Last week ₹90,071.99',
    );
    fireEvent.mouseLeave(chart());
    expect(readout()).toHaveTextContent('Best day');
  });
  it('is one Tab stop, and the keys move between the days', async () => {
    const { user } = show(await projection());
    await user.click(screen.getByRole('button', { name: 'Table' }));
    await user.tab();
    expect(bars()[0]).toHaveFocus();
    await user.keyboard('{ArrowLeft}{ArrowRight}');
    expect(bars()[1]).toHaveFocus();
    expect(readout()).toHaveTextContent('27/10/2026: ₹0.00 · 0 bills');
    // The mouse shows another day but does not move the keys.
    fireEvent.mouseEnter(bars()[2]);
    expect(readout()).toHaveTextContent('28/10/2026');
    fireEvent.mouseLeave(chart());
    expect(readout()).toHaveTextContent('27/10/2026');
    await user.keyboard('{End}{ArrowRight}');
    expect(bars()[6]).toHaveFocus();
    expect(readout()).toHaveTextContent('Last week ₹50,000.00');
    await user.keyboard('{Home}');
    expect(bars()[0]).toHaveFocus();
    expect(bars().filter((bar) => bar.tabIndex === 0)).toHaveLength(1);
    await user.tab();
    expect(readout()).toHaveTextContent('Best day');
  });
  it('names each day for a screen reader, and marks today', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-28T10:00:00+05:30'));
    show(await projection());
    expect(bars()).toHaveLength(7);
    expect(bars()[2]).toHaveAccessibleName(
      'Today, 28/10/2026: ₹99,000.00, 7 bills. Last week, 21/10/2026: ₹50,000.00, 7 bills',
    );
    expect(bars()[2]).toHaveTextContent('₹99KToday');
    expect(bars()[1]).toHaveTextContent(/^Tue$/);
    expect(bars()[3]).toHaveAccessibleName(
      'Not yet, or not in this period. Last week, 22/10/2026: ₹50,000.00, 7 bills',
    );
    expect(chart()).toHaveAccessibleName(/sale of each day/);
  });
  it.each(['Bar', 'Line'] as const)(
    'draws a %s chart to the same round scale',
    async (format) => {
      const { container } = show(await projection(), format);
      // Top line ₹2L, so ₹1,72,507.20 is 86.2% high.
      expect(container.querySelector('.home-axis')).toHaveTextContent(
        '₹0₹50K₹1L₹1.5L₹2L',
      );
      const mark = bars()[0].querySelector<HTMLElement>(
        format === 'Bar' ? '.home-fill:not(.home-fill--before)' : '.home-dot',
      );
      expect(format === 'Bar' ? mark?.style.height : mark?.style.bottom).toBe(
        '86.2%',
      );
      expect(container.querySelectorAll('polyline')).toHaveLength(
        format === 'Line' ? 2 : 0,
      );
    },
  );
  it('keeps very large amounts exact and does not break without any sale', async () => {
    const data = await projection();
    data.comparison = null;
    data.series[0].salesPaise = '900719925474099300';
    const { rerender, container } = show(data);
    expect(readout()).toHaveTextContent('₹9,00,71,99,25,47,40,993.00');
    data.series = data.series.map((day) => ({ ...day, salesPaise: '0' }));
    rerender(<SalesTrend data={{ ...data }} names={names} caption="" />);
    expect(readout()).toBeEmptyDOMElement();
    expect(container.innerHTML).not.toMatch(/NaN|Infinity/);
  });
  it('shows a month as a month, never as a day', async () => {
    const data = await projection();
    data.comparison = null;
    data.series = [
      { date: '2026-10', salesPaise: '17250720', invoiceCount: 7 },
    ];
    show(data);
    expect(readout()).toHaveTextContent('Best month: Oct 2026, ₹1,72,507.20');
    expect(bars()[0]).toHaveAccessibleName('10/2026: ₹1,72,507.20, 7 bills');
  });
  it('names only some days of a long period, and always today', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-30T10:00:00+05:30'));
    const data = await projection();
    data.comparison = null;
    data.series = Array.from({ length: 30 }, (_, index) => ({
      date: shiftDays('2026-10-01', index),
      salesPaise: '100000',
      invoiceCount: 1,
    }));
    show(data);
    expect(
      bars()
        .map((bar) => bar.textContent)
        .filter(Boolean),
    ).toEqual([
      '1 Oct',
      '5 Oct',
      '9 Oct',
      '13 Oct',
      '17 Oct',
      '21 Oct',
      '25 Oct',
      'Today',
    ]);
  });
  it('has every exact number in the table, and changes the type at once', async () => {
    const { user, onFormat } = show(await projection(), 'Table');
    const values = screen.getByRole('region', {
      name: 'Exact sales chart values',
    });
    expect(within(values).getByText('₹1,72,507.20')).toBeVisible();
    expect(within(values).getByText('₹0.00')).toBeVisible();
    expect(within(values).getByText('25/10/2026')).toBeVisible();
    expect(
      within(values).getAllByText('Not yet, or not in this period'),
    ).toHaveLength(4);
    expect(
      within(values).getAllByRole('columnheader', { name: 'Bills' }),
    ).toHaveLength(2);
    await user.click(screen.getByRole('button', { name: 'Line' }));
    expect(onFormat).toHaveBeenCalledWith('Line');
  });
});
