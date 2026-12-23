import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { makeApi, party } from '../invoice-entry/InvoiceEditor.fixtures';
import { SmartInsights } from './SmartInsights';

const today = '2026-10-23';
const baseline = {
  period: { fromDate: today, toDate: today },
  salesPaise: '60000',
  invoiceCount: 1,
  receiptsPaise: '0',
  reversalsPaise: '0',
  paymentsReceivedPaise: '0',
  nonCashDiscountsPaise: '0',
  outstandingPaise: '60000',
  receivableCount: 1,
  series: [],
  recentInvoices: [],
};
const dashboardResult = {
  ...baseline,
  salesPaise: '120000',
  receiptsPaise: '10000',
  paymentsReceivedPaise: '10000',
  outstandingPaise: '110000',
  dueNowPaise: '999900',
  dueNowCount: 9,
  comparison: {
    baseline,
    salesDeltaPaise: '60000',
    paymentsDeltaPaise: '10000',
    outstandingDeltaPaise: '50000',
    benchmark: null,
  },
};
function report() {
  return {
    rows: [
      {
        id: 'invoice-1',
        partyId: party.id,
        partyName: party.name,
        date: '2026-10-01',
        kind: 'INVOICE',
        reference: 'XL1',
        debitPaise: '1000',
        creditPaise: '0',
        balancePaise: '1000',
        dueDate: '2026-10-15',
        agingBucket: '1-30',
      },
    ],
    totalRows: 1,
    datasetToken: 'stable',
    openingBalancePaise: '0',
    debitPaise: '1000',
    creditPaise: '0',
    balancePaise: '1000',
    closingBalancePaise: '1000',
  };
}
it('uses native complete ranking, alongside locally sourced trends and priority dues', async () => {
  const dashboard = vi.fn().mockResolvedValue(dashboardResult);
  const topSellingItems = vi.fn().mockResolvedValue({
    items: [
      {
        id: 'i1',
        name: 'Saved Item',
        unit: 'pcs',
        qty7: '1125000',
        qty30: '2000000',
        amount7: '563',
        amount30: '1000',
      },
    ],
    excludedUnresolvedLines: 0,
  });
  const getInvoice = vi.fn();
  render(
    <SmartInsights
      api={makeApi({
        dashboard,
        financialReport: vi.fn().mockResolvedValue(report()),
        topSellingItems,
        getInvoice,
      })}
      parties={[{ ...party, outstandingPaise: '110000' }]}
    />,
  );
  expect(
    await screen.findByText('Ask these parties for payment first'),
  ).toBeVisible();
  expect(
    screen.getByRole('heading', { name: /Top selling items/ }),
  ).toBeVisible();
  expect(screen.getByText('Late bill')).toBeVisible();
  // Every amount in the cards is the one Rust sent.
  const cards = screen.getByRole('region', { name: 'Business totals' });
  expect(cards).toHaveTextContent('Sale₹1,200.001 bill');
  expect(cards).toHaveTextContent(
    'Change in sale+100%Against the 7 days before',
  );
  expect(cards).toHaveTextContent('Money received₹100.00');
  expect(cards).toHaveTextContent('To receive₹1,100.00');
  expect(
    screen.getByRole('row', { name: 'Saved Item · pcs 1.125 2 ₹5.63 ₹10.00' }),
  ).toBeVisible();
  expect(topSellingItems).toHaveBeenCalledWith(
    expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
  );
  expect(getInvoice).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole('button', { name: 'Last 30 days' }));
  expect(cards).toHaveTextContent('Against the 30 days before');
  await waitFor(() => expect(dashboard).toHaveBeenCalledTimes(2));
});
it('does not truncate native ranking when more than 150 items qualify', async () => {
  const items = Array.from({ length: 170 }, (_, n) => ({
    id: 'item-' + n,
    name: 'Synthetic Product ' + n,
    unit: 'pcs',
    qty7: String((170 - n) * 1000000),
    qty30: String((170 - n) * 1000000),
    amount7: String(n + 1),
    amount30: String(n + 1),
  }));
  render(
    <SmartInsights
      api={makeApi({
        dashboard: vi.fn().mockResolvedValue(dashboardResult),
        financialReport: vi.fn().mockResolvedValue(report()),
        topSellingItems: vi.fn().mockResolvedValue({
          items,
          excludedUnresolvedLines: 2,
        }),
      })}
      parties={[]}
    />,
  );
  expect(await screen.findByText(/Synthetic Product 0/)).toBeVisible();
  await userEvent.click(
    screen.getByRole('button', { name: 'Show all 170 items' }),
  );
  expect(screen.getByText(/Synthetic Product 169/)).toBeVisible();
  expect(
    screen.queryByText('Too many invoices for the bounded local view'),
  ).not.toBeInTheDocument();
  expect(
    screen.getByText(/Left out: 2 old bill lines without a matched item/),
  ).toBeVisible();
});
