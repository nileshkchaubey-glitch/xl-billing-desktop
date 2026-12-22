import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import type {
  PayablesReport,
  PaymentOutReport,
  PurchaseReport,
} from '../../../../../packages/contracts';
import { makeApi, party } from '../invoice-entry/InvoiceEditor.fixtures';
import {
  PayablesReportView,
  PaymentOutReportView,
  PurchaseReportView,
} from './PurchaseReports';

const supplier = {
  ...party,
  id: 'supplier-1',
  name: 'Synthetic Supplier Alpha',
  partyType: 'SUPPLIER' as const,
};

function blobText(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob);
  });
}

function captureCsv() {
  const blobs: Blob[] = [];
  Object.assign(URL, {
    createObjectURL: (blob: Blob) => {
      blobs.push(blob);
      return 'blob:purchase-report';
    },
    revokeObjectURL: () => undefined,
  });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(
    () => undefined,
  );
  return async () =>
    (await blobText(blobs[blobs.length - 1]))
      .replace(/^\uFEFF/, '')
      .split('\r\n');
}

afterEach(() => vi.restoreAllMocks());

const purchases: PurchaseReport = {
  rows: [
    {
      id: 'b1',
      purchaseNumber: 'PUR/2026-27/000001',
      billDate: '2026-10-10',
      dueDate: null,
      supplierId: 'supplier-1',
      supplierName: 'Synthetic Supplier Alpha',
      supplierBillNo: 'A-17',
      lineCount: 1,
      subtotalPaise: '68500',
      discountPaise: '500',
      otherChargesPaise: '1000',
      roundOffPaise: '0',
      totalPaise: '69000',
      paidPaise: '5000',
      toPayPaise: '64000',
    },
    {
      id: 'b2',
      purchaseNumber: 'PUR/2026-27/000002',
      billDate: '2026-11-05',
      dueDate: '2026-11-20',
      supplierId: 'supplier-2',
      supplierName: 'Synthetic Both Beta',
      supplierBillNo: null,
      lineCount: 2,
      subtotalPaise: '10040',
      discountPaise: '0',
      otherChargesPaise: '0',
      roundOffPaise: '-40',
      totalPaise: '10000',
      paidPaise: '2000',
      toPayPaise: '8000',
    },
  ],
  billCount: 2,
  subtotalPaise: '78540',
  discountPaise: '500',
  otherChargesPaise: '1000',
  roundOffPaise: '-40',
  totalPaise: '79000',
  paidPaise: '7000',
  toPayPaise: '72000',
};

it('Purchase Report shows Rust totals with discount, charges and round-off, filters by supplier and dates, and exports', async () => {
  const user = userEvent.setup();
  const purchaseReport = vi.fn().mockResolvedValue(purchases);
  const csv = captureCsv();
  render(
    <PurchaseReportView
      api={makeApi({ purchaseReport })}
      parties={[party, supplier]}
    />,
  );
  expect(await screen.findByTestId('purchase-report-total')).toHaveTextContent(
    '₹790.00',
  );
  expect(purchaseReport).toHaveBeenCalledWith({
    supplierId: null,
    fromDate: null,
    toDate: null,
  });
  // Only Supplier and Both parties are offered.
  const supplierBox = screen.getByRole('combobox', { name: 'Supplier' });
  expect(supplierBox).toHaveValue('All suppliers');
  await user.click(supplierBox);
  const names = within(screen.getByRole('listbox'))
    .getAllByRole('option')
    .map((option) => option.textContent);
  expect(names).toHaveLength(2);
  expect(names.join()).not.toContain(party.name);
  await user.click(screen.getByRole('option', { name: /Supplier Alpha/ }));
  // The old numbers stay with a note, and cannot be exported or printed.
  const applied = screen.getByRole('region', {
    name: 'Applied purchase filters',
  });
  expect(applied).toHaveTextContent(
    'Showing: All suppliers · All datesFilters changed.',
  );
  expect(screen.getByRole('button', { name: 'Export CSV' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Print' })).toBeDisabled();
  await user.selectOptions(screen.getByLabelText('Dates'), 'Choose dates');
  await user.type(screen.getByLabelText('From date'), '2026-10-01');
  await user.type(screen.getByLabelText('To date'), '2026-09-01');
  await user.click(screen.getByRole('button', { name: 'Run report' }));
  expect(screen.getByLabelText('From date')).toHaveAccessibleDescription(
    'From date must be on or before To date.',
  );
  expect(screen.getByLabelText('From date')).toHaveFocus();
  expect(purchaseReport).toHaveBeenCalledOnce();
  await user.clear(screen.getByLabelText('To date'));
  await user.type(screen.getByLabelText('To date'), '2026-10-31');
  await user.click(screen.getByRole('button', { name: 'Run report' }));
  await waitFor(() =>
    expect(purchaseReport).toHaveBeenLastCalledWith({
      supplierId: 'supplier-1',
      fromDate: '2026-10-01',
      toDate: '2026-10-31',
    }),
  );
  await screen.findByTestId('purchase-report-total');
  expect(applied).toHaveTextContent(
    'Showing: Synthetic Supplier Alpha · 01/10/2026 to 31/10/2026',
  );
  expect(applied).not.toHaveTextContent('Filters changed');
  await user.click(screen.getByRole('button', { name: 'Export CSV' }));
  const lines = await csv();
  expect(lines[0]).toBe(
    '"Bill date","Our no.","Supplier bill no.","Supplier","Subtotal","Discount","Other charges","Round-off","Total","Paid","To pay"',
  );
  expect(lines[1]).toBe(
    '"10/10/2026","PUR/2026-27/000001","A-17","Synthetic Supplier Alpha","685.00","5.00","10.00","0.00","690.00","50.00","640.00"',
  );
  expect(lines[3]).toBe(
    `"Total (2 bills)","","","","785.40","5.00","10.00","'-0.40","790.00","70.00","720.00"`,
  );
});

const payments: PaymentOutReport = {
  rows: [
    {
      id: 'p1',
      paymentDate: '2026-10-20',
      supplierId: 'supplier-1',
      supplierName: 'Synthetic Supplier Alpha',
      method: 'UPI',
      reference: 'UTR-1',
      source: 'PAYMENT_OUT',
      paidFor: 'PUR/2026-27/000001',
      amountPaise: '5000',
    },
    {
      id: 'p2',
      paymentDate: '2026-11-10',
      supplierId: 'supplier-2',
      supplierName: 'Synthetic Both Beta',
      method: 'CASH',
      reference: '',
      source: 'PAID_NOW',
      paidFor: 'PUR/2026-27/000002, Opening To pay',
      amountPaise: '2000',
    },
  ],
  paymentCount: 2,
  totalPaise: '7000',
  byMethod: [
    { method: 'CASH', paymentCount: 1, amountPaise: '2000' },
    { method: 'UPI', paymentCount: 1, amountPaise: '5000' },
  ],
};

it('Payment-Out Report shows totals by method and filters by method', async () => {
  const user = userEvent.setup();
  const paymentOutReport = vi.fn().mockResolvedValue(payments);
  const csv = captureCsv();
  render(
    <PaymentOutReportView
      api={makeApi({ paymentOutReport })}
      parties={[supplier]}
    />,
  );
  expect(
    await screen.findByTestId('payment-out-report-total'),
  ).toHaveTextContent('₹70.00');
  const byMethod = screen.getByRole('region', {
    name: 'Payment-Out totals by method',
  });
  expect(byMethod).toHaveTextContent('Cash (1)₹20.00');
  expect(byMethod).toHaveTextContent('UPI (1)₹50.00');
  const table = screen.getByRole('region', { name: 'Payment-Out Report rows' });
  expect(within(table).getAllByRole('row')[2]).toHaveTextContent('Paid now');
  await user.selectOptions(
    screen.getByRole('combobox', { name: 'Method' }),
    'UPI',
  );
  await user.click(screen.getByRole('button', { name: 'Run report' }));
  await waitFor(() =>
    expect(paymentOutReport).toHaveBeenLastCalledWith({
      supplierId: null,
      fromDate: null,
      toDate: null,
      method: 'UPI',
    }),
  );
  await screen.findByTestId('payment-out-report-total');
  await user.click(screen.getByRole('button', { name: 'Export CSV' }));
  const lines = await csv();
  expect(lines[2]).toBe(
    '"10/11/2026","Synthetic Both Beta","Cash","","PUR/2026-27/000002, Opening To pay","20.00"',
  );
  expect(lines[3]).toBe('"Total (2 payments)","","","","","70.00"');
});

const payables: PayablesReport = {
  asOfDate: '2026-12-21',
  rows: [
    {
      supplierId: 'supplier-1',
      supplierName: 'Synthetic Supplier Alpha',
      supplierPhone: '',
      openCount: 4,
      oldestDate: '2026-09-01',
      oldestDueDate: '2026-09-01',
      toPayPaise: '72000',
      days0To30Paise: '2000',
      days31To60Paise: '0',
      days61To90Paise: '67000',
      days90PlusPaise: '3000',
    },
  ],
  toPayPaise: '72000',
  days0To30Paise: '2000',
  days31To60Paise: '0',
  days61To90Paise: '67000',
  days90PlusPaise: '3000',
};

it('Who I have to pay shows To pay with ageing buckets and their total', async () => {
  const user = userEvent.setup();
  const payablesReport = vi.fn().mockResolvedValue(payables);
  const csv = captureCsv();
  render(<PayablesReportView api={makeApi({ payablesReport })} />);
  expect(await screen.findByTestId('payables-total')).toHaveTextContent(
    '₹720.00',
  );
  expect(payablesReport).toHaveBeenCalledWith({ asOfDate: null });
  const table = screen.getByRole('region', { name: 'Who I have to pay rows' });
  const total = within(table).getByText('Total (1 supplier)').closest('tr')!;
  expect(total).toHaveTextContent('₹20.00₹0.00₹670.00₹30.00₹720.00');
  await user.type(screen.getByLabelText(/Age counted to/), '2026-12-31');
  await user.click(screen.getByRole('button', { name: 'Run report' }));
  await waitFor(() =>
    expect(payablesReport).toHaveBeenLastCalledWith({
      asOfDate: '2026-12-31',
    }),
  );
  await screen.findByTestId('payables-total');
  await user.click(screen.getByRole('button', { name: 'Export CSV' }));
  const lines = await csv();
  expect(lines[1]).toBe(
    '"Synthetic Supplier Alpha","4","01/09/2026","01/09/2026","20.00","0.00","670.00","30.00","720.00"',
  );
});

it('shows a Rust error as it is', async () => {
  const payablesReport = vi
    .fn()
    .mockRejectedValue(new Error('Stored To pay invariant failed'));
  render(<PayablesReportView api={makeApi({ payablesReport })} />);
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Stored To pay invariant failed',
  );
});
