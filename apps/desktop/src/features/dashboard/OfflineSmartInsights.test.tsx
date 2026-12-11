import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type {
  FinancialReport,
  Party,
  ReportRow,
} from '../../../../../packages/contracts';
import { makeApi, party } from '../invoice-entry/InvoiceEditor.fixtures';
import { OfflineSmartInsights } from './OfflineSmartInsights';
import { Dashboard } from './Dashboard';
import { presetPeriod } from './dashboardPeriod';
import { SalesTrend } from './SalesTrend';
import { todayInIndia } from '../../lib/money';

const selection = presetPeriod('This month', '2026-10-29');
const parties: Party[] = ['a', 'b', 'c', 'd'].map((id) => ({
  ...party,
  id,
  name: `Party ${id}`,
}));
const rows: ReportRow[] = parties.map((p) => ({
  id: p.id,
  partyId: p.id,
  partyName: p.name,
  date: '2026-10-01',
  kind: 'INVOICE',
  reference: p.id,
  debitPaise: '1000',
  creditPaise: '500',
  balancePaise: '500',
  dueDate: '2000-01-01',
  agingBucket: '',
}));
function report(rows: ReportRow[]): FinancialReport {
  return {
    rows,
    totalRows: rows.length,
    datasetToken: 'snapshot',
    debitPaise: '0',
    creditPaise: '0',
    balancePaise: '0',
    openingBalancePaise: '0',
    closingBalancePaise: '0',
  };
}
async function props() {
  const api = makeApi({
    financialReport: vi.fn().mockResolvedValue(report(rows)),
  });
  return {
    api,
    parties,
    data: await api.dashboard(selection, null),
    onReceivePayment: vi.fn(),
    onViewStatement: vi.fn(),
    onNewSale: vi.fn(),
  };
}
describe('Offline Smart Insights', () => {
  it('shows exactly three distinct follow-ups and navigates with verified party identities', async () => {
    const p = await props();
    render(<OfflineSmartInsights {...p} />);
    await screen.findByText('Party a');
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(screen.queryByText('Party d')).not.toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(
      screen.getByRole('button', { name: 'Receive payment from Party a' }),
    );
    await user.click(
      screen.getByRole('button', { name: 'View statement for Party b' }),
    );
    expect(p.onReceivePayment).toHaveBeenCalledWith('a');
    expect(p.onViewStatement).toHaveBeenCalledWith('b');
    expect(p.api.createPayment).not.toHaveBeenCalled();
    expect(
      screen.queryByText('Rule-based local analysis'),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText('Overdue parties').nextElementSibling,
    ).toHaveTextContent('4');
    expect(
      screen.getByText('Parties with a balance').nextElementSibling,
    ).toHaveTextContent('4');
  });
  it('keeps full Unicode names and exact totals, and never labels today, future or undated balances overdue', async () => {
    const p = await props();
    const name = 'Synthetic Long Party व्यापार नाम '.repeat(4);
    p.parties = [{ ...parties[0], name }];
    vi.mocked(p.api.financialReport).mockResolvedValue(
      report([
        {
          ...rows[0],
          id: 'today',
          balancePaise: '17000000',
          dueDate: todayInIndia(),
        },
        {
          ...rows[0],
          id: 'future',
          balancePaise: '250720',
          dueDate: '9999-12-31',
        },
        { ...rows[0], id: 'undated', balancePaise: '0', dueDate: null },
      ]),
    );
    render(<OfflineSmartInsights {...p} />);
    const row = await screen.findByRole('listitem');
    expect(within(row).getByText(name.trim(), { exact: true })).toHaveAttribute(
      'title',
      name,
    );
    expect(within(row).getByText('₹1,72,507.20')).toBeInTheDocument();
    expect(within(row).getByText('Outstanding')).toBeInTheDocument();
    expect(
      screen.queryByText('Overdue', { exact: true }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText('Overdue parties').nextElementSibling,
    ).toHaveTextContent('0');
    expect(
      screen.getByText('Parties with a balance').nextElementSibling,
    ).toHaveTextContent('1');
    expect(screen.getByText('Parties').nextElementSibling).toHaveTextContent(
      '1',
    );
    expect(
      within(row).getByRole('button', {
        name: `View statement for ${name}`.trim(),
      }),
    ).toBeInTheDocument();
  });
  it('shows compact loading and zero states without invented metrics', async () => {
    const p = await props();
    let finish!: (value: FinancialReport) => void;
    vi.mocked(p.api.financialReport).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    render(<OfflineSmartInsights {...p} />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading balances');
    expect(
      screen.queryByText('Parties with a balance'),
    ).not.toBeInTheDocument();
    await act(async () => finish(report([])));
    expect(screen.getByText('No unpaid balances.')).toBeInTheDocument();
    expect(
      screen.getByText('Parties with a balance').nextElementSibling,
    ).toHaveTextContent('0');
    expect(screen.getByText('₹0.00')).toBeInTheDocument();
    expect(screen.queryByRole('listitem')).not.toBeInTheDocument();
  });
  it('retries failed reads, clears stale suggestions on party scope change and ignores late responses', async () => {
    const p = await props();
    let late!: (report: FinancialReport) => void;
    vi.mocked(p.api.financialReport).mockRejectedValueOnce(
      new Error('Synthetic read failed'),
    );
    const view = render(<OfflineSmartInsights {...p} />);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Synthetic read failed',
    );
    await userEvent.click(
      screen.getByRole('button', { name: 'Retry insights' }),
    );
    await screen.findByText('Party a');
    vi.mocked(p.api.financialReport).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          late = resolve;
        }),
    );
    view.rerender(<OfflineSmartInsights {...p} parties={[...parties]} />);
    expect(screen.queryByText('Party a')).not.toBeInTheDocument();
    const next = makeApi();
    view.rerender(<OfflineSmartInsights {...p} api={next} />);
    await screen.findByText('No unpaid balances.');
    await act(async () => late(report(rows)));
    expect(screen.queryByText('Party a')).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Create a sale' }),
    ).toBeInTheDocument();
  });
  it('labels undated high outstanding suggestions without calling them overdue', async () => {
    const p = await props();
    vi.mocked(p.api.financialReport).mockResolvedValue(
      report([
        { ...rows[0], dueDate: null, balancePaise: '1000000', kind: 'OPENING' },
      ]),
    );
    render(<OfflineSmartInsights {...p} />);
    await screen.findByText('Party a');
    expect(
      screen.getByRole('heading', { name: 'Largest balances due' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Total due')).toBeInTheDocument();
    expect(screen.getByText('Outstanding')).toBeInTheDocument();
    expect(
      screen.queryByText('Overdue', { exact: true }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/Missing due dates/)).not.toBeInTheDocument();
  });
});
describe('Dashboard invoice actions and chart', () => {
  it('blocks duplicate quick-pay requests and hides Receive for zero/negative balances and opening records', async () => {
    const p = await props();
    const data = {
      ...p.data,
      invoiceCount: 1,
      recentInvoices: [
        rows[0],
        { ...rows[1], balancePaise: '0' },
        { ...rows[2], balancePaise: '-1' },
        { ...rows[3], kind: 'OPENING' },
      ],
    };
    vi.mocked(p.api.dashboard).mockResolvedValue(data);
    let done!: () => void;
    const pay = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          done = resolve;
        }),
    );
    const open = vi.fn();
    render(
      <Dashboard
        api={p.api}
        parties={parties}
        selection={selection}
        onSelection={vi.fn()}
        comparisonSelection={{ mode: 'Off', custom: null }}
        onComparison={vi.fn()}
        onNewSale={vi.fn()}
        onReceivePayment={vi.fn()}
        onViewInvoices={vi.fn()}
        onOpenInvoice={open}
        onPartyPayment={vi.fn()}
        onViewStatement={vi.fn()}
        onQuickPayInvoice={pay}
      />,
    );
    const receive = await screen.findByRole('button', {
      name: 'Receive payment for invoice a',
    });
    expect(
      screen.getAllByRole('button', { name: /Receive payment for invoice/ }),
    ).toHaveLength(1);
    await userEvent.dblClick(receive);
    expect(pay).toHaveBeenCalledExactlyOnceWith('a');
    expect(receive).toBeDisabled();
    await act(async () => done());
    await waitFor(() => expect(receive).toBeEnabled());
    await userEvent.click(
      screen.getByRole('button', { name: 'View invoice a' }),
    );
    expect(open).toHaveBeenCalledExactlyOnceWith('a');
  });
  it('uses calendar labels and preserves exact values, baseline and zero sales', async () => {
    const p = await props();
    const data = {
      ...p.data,
      invoiceCount: 1,
      salesPaise: '900719925474099300',
      series: [
        {
          date: '2026-10-01',
          invoiceCount: 1,
          salesPaise: '900719925474099300',
        },
        { date: '2026-10-29', invoiceCount: 0, salesPaise: '0' },
      ],
    };
    render(<SalesTrend data={data} caption="" onViewBaseline={vi.fn()} />);
    expect(screen.getByText('1 Oct')).toBeInTheDocument();
    expect(screen.getByText('29 Oct')).toBeInTheDocument();
    expect(screen.queryByText('Day 1')).not.toBeInTheDocument();
    await userEvent.click(
      screen.getByRole('button', { name: 'Show exact chart values' }),
    );
    expect(
      screen.getByRole('region', { name: 'Exact sales chart values' }),
    ).toHaveTextContent('2026-10-29');
    expect(
      screen.getByRole('group', { name: /Sales trend/ }),
    ).not.toHaveAttribute('viewBox', expect.stringContaining('NaN'));
  });
});
