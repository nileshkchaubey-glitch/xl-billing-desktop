import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import {
  makeApi,
  party,
  record,
} from '../invoice-entry/InvoiceEditor.fixtures';
import { SmartInsights } from './SmartInsights';

it('shows sourced local sales trends, priority dues and no external provider', async () => {
  const today = '2026-10-23';
  const empty = {
    period: { fromDate: today, toDate: today },
    salesPaise: '120000',
    invoiceCount: 1,
    receiptsPaise: '10000',
    reversalsPaise: '0',
    paymentsReceivedPaise: '10000',
    nonCashDiscountsPaise: '0',
    outstandingPaise: '110000',
    receivableCount: 1,
    series: [],
    recentInvoices: [],
    comparison: {
      baseline: {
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
      },
      salesDeltaPaise: '60000',
      paymentsDeltaPaise: '10000',
      outstandingDeltaPaise: '50000',
      benchmark: null,
    },
  };
  const dashboard = vi.fn().mockResolvedValue(empty);
  const financialReport = vi.fn().mockResolvedValue({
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
  });
  render(
    <SmartInsights
      api={makeApi({
        dashboard,
        financialReport,
        getInvoice: vi.fn().mockResolvedValue(record),
      })}
      parties={[{ ...party, outstandingPaise: '110000' }]}
      invoices={[
        {
          id: record.id,
          invoiceNumber: record.invoiceNumber,
          invoiceDate: '2026-10-20',
          partyName: record.partyName,
          status: 'ISSUED',
          totalPaise: record.totalPaise,
          receivedPaise: record.receivedPaise,
          balancePaise: record.balancePaise,
        },
      ]}
    />,
  );
  expect(await screen.findByText('Priority collections')).toBeVisible();
  expect(
    screen.getByRole('heading', { name: /Top selling items/ }),
  ).toBeVisible();
  expect(screen.getByText('Past due date')).toBeVisible();
  expect(screen.getByText('+100% vs previous period')).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Last 30 days' }));
  await waitFor(() => expect(dashboard).toHaveBeenCalledTimes(2));
});
