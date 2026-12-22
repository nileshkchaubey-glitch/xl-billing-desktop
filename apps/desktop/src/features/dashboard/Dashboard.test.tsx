import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type {
  BillingApi,
  DashboardPeriod,
  DashboardProjection,
} from '../../../../../packages/contracts';
import { makeApi } from '../invoice-entry/InvoiceEditor.fixtures';
import { Dashboard } from './Dashboard';
import { presetPeriod } from './dashboardPeriod';

const month = presetPeriod('This month', '2026-10-21');
function projection(
  period: DashboardPeriod = month,
  sales = '10000',
): DashboardProjection {
  return {
    period,
    comparison: null,
    salesPaise: sales,
    invoiceCount: 1,
    receiptsPaise: '3000',
    reversalsPaise: '1000',
    paymentsReceivedPaise: '2000',
    nonCashDiscountsPaise: '500',
    outstandingPaise: '25000',
    receivableCount: 2,
    series: [{ date: period.fromDate, invoiceCount: 1, salesPaise: sales }],
    recentInvoices: [
      {
        id: 'invoice-1',
        date: period.fromDate,
        reference: 'SYNTHETIC-1',
        partyId: 'p1',
        partyName: 'Synthetic Party',
        kind: 'INVOICE',
        debitPaise: sales,
        creditPaise: '2000',
        balancePaise: '8000',
        dueDate: null,
        agingBucket: '',
      },
    ],
  };
}
function setup(api: BillingApi) {
  const onNewSale = vi.fn(),
    onReceivePayment = vi.fn(),
    onViewInvoices = vi.fn(),
    onOpenInvoice = vi.fn();
  function Subject() {
    const [selection, onSelection] = useState(month);
    const [comparisonSelection, onComparison] = useState<
      import('./dashboardPeriod').ComparisonSelection
    >({ mode: 'Off', custom: null });
    return (
      <Dashboard
        parties={[]}
        onPartyPayment={vi.fn()}
        onViewStatement={vi.fn()}
        onQuickPayInvoice={vi.fn().mockResolvedValue(undefined)}
        {...{
          api,
          selection,
          onSelection,
          comparisonSelection,
          onComparison,
          onNewSale,
          onReceivePayment,
          onViewInvoices,
          onOpenInvoice,
        }}
      />
    );
  }
  render(<Subject />);
  return {
    user: userEvent.setup(),
    onNewSale,
    onReceivePayment,
    onViewInvoices,
    onOpenInvoice,
  };
}
describe('Dashboard period flow', () => {
  it('edits, validates, cancels and applies custom dates without replacing applied data early', async () => {
    const api = makeApi({
      dashboard: vi
        .fn()
        .mockImplementation(async (period) => projection(period)),
    });
    const { user } = setup(api);
    await screen.findByText('SYNTHETIC-1');
    await user.selectOptions(screen.getByLabelText('Period'), 'Custom range');
    fireEvent.change(screen.getByLabelText('From'), {
      target: { value: '2026-11-01' },
    });
    await user.click(screen.getByRole('button', { name: 'Apply' }));
    expect(screen.getByLabelText('From')).toHaveAccessibleDescription(
      /From date must be/,
    );
    expect(api.dashboard).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('dashboard-period')).toHaveTextContent(
      '1 Oct 2026',
    );
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByLabelText('Period')).toHaveValue('This month');
    await user.selectOptions(screen.getByLabelText('Period'), 'Custom range');
    fireEvent.change(screen.getByLabelText('From'), {
      target: { value: '2026-09-01' },
    });
    fireEvent.change(screen.getByLabelText('To'), {
      target: { value: '2026-09-30' },
    });
    expect(api.dashboard).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Apply' }));
    await waitFor(() =>
      expect(api.dashboard).toHaveBeenLastCalledWith(
        {
          fromDate: '2026-09-01',
          toDate: '2026-09-30',
        },
        null,
      ),
    );
    expect(screen.getByTestId('dashboard-period')).toHaveTextContent(
      '1 Sept 2026',
    );
  });
  it('discards stale responses and retains correctly labeled last data on error and retry', async () => {
    let resolveFirst: (result: DashboardProjection) => void = () => undefined;
    const api = makeApi({
      dashboard: vi
        .fn()
        .mockImplementationOnce(
          () =>
            new Promise<DashboardProjection>((resolve) => {
              resolveFirst = resolve;
            }),
        )
        .mockImplementationOnce(async (period) => projection(period, '22200'))
        .mockRejectedValueOnce(new Error('Synthetic read failed'))
        .mockImplementation(async (period) => projection(period, '33300')),
    });
    const { user } = setup(api);
    await user.selectOptions(screen.getByLabelText('Period'), 'Previous year');
    await waitFor(() =>
      expect(screen.getByTestId('dashboard-sales')).toHaveTextContent(
        '₹222.00',
      ),
    );
    const appliedText = screen.getByTestId('dashboard-period').textContent;
    await act(async () => resolveFirst(projection()));
    expect(screen.getByTestId('dashboard-sales')).toHaveTextContent('₹222.00');
    await user.selectOptions(screen.getByLabelText('Period'), 'Yesterday');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Synthetic read failed',
    );
    expect(screen.getByTestId('dashboard-period').textContent).toBe(
      appliedText,
    );
    expect(screen.getByText(/These numbers are of/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Load again' }));
    await waitFor(() =>
      expect(screen.getByTestId('dashboard-sales')).toHaveTextContent(
        '₹333.00',
      ),
    );
  });
  it('shows exact local measures and working actions, and isolates F2 while a dialog is open', async () => {
    const api = makeApi({ dashboard: vi.fn().mockResolvedValue(projection()) });
    const { user, onNewSale, onReceivePayment, onViewInvoices, onOpenInvoice } =
      setup(api);
    await screen.findByText('SYNTHETIC-1');
    expect(screen.getByTestId('dashboard-payments')).toHaveTextContent(
      '₹20.00',
    );
    expect(screen.getByTestId('dashboard-outstanding')).toHaveTextContent(
      '₹250.00',
    );
    await user.click(screen.getByRole('button', { name: 'Compare periods' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('Discounts');
    expect(screen.getByRole('dialog')).toHaveTextContent('Reversed receipts');
    await user.keyboard('{F2}');
    expect(onNewSale).not.toHaveBeenCalled();
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'See all bills' }));
    expect(onViewInvoices).toHaveBeenCalledWith(month);
    await user.click(screen.getByRole('button', { name: 'SYNTHETIC-1' }));
    expect(onOpenInvoice).toHaveBeenCalledWith('invoice-1');
    await user.click(screen.getByRole('button', { name: 'Receive Payment' }));
    expect(onReceivePayment).toHaveBeenCalledOnce();
    await user.keyboard('{F2}');
    expect(onNewSale).toHaveBeenCalledOnce();
    expect(
      screen.queryByText(
        /Rule-based local analysis|For .*you sold|No overdue balances/,
      ),
    ).not.toBeInTheDocument();
    expect(api.createInvoice).not.toHaveBeenCalled();
    expect(api.createPayment).not.toHaveBeenCalled();
  });
  it('shows an honest empty state and rejects a response for a different scope', async () => {
    const api = makeApi({
      dashboard: vi
        .fn()
        .mockImplementationOnce(async (period) => ({
          ...projection(period, '0'),
          invoiceCount: 0,
          recentInvoices: [],
        }))
        .mockResolvedValue(
          projection({ fromDate: '2000-01-01', toDate: '2000-01-02' }),
        ),
    });
    const { user } = setup(api);
    await screen.findByText(/No bills in this period/);
    expect(
      screen.queryByRole('group', { name: /Sales trend/ }),
    ).not.toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Period'), 'Previous year');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'different period',
    );
    expect(screen.getByTestId('dashboard-sales')).toHaveTextContent('₹0.00');
  });
});
