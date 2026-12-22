import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import type { ListFilter, Payment } from '../../../../../packages/contracts';
import { todayInIndia } from '../../lib/money';
import { makeApi, party } from '../invoice-entry/InvoiceEditor.fixtures';
import { Payments } from './Payments';
import { render } from './Payments.fixtures';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function receipt(index: number, overrides: Partial<Payment> = {}): Payment {
  const day = String(30 - index).padStart(2, '0');
  return {
    id: `receipt-${String(index).padStart(2, '0')}`,
    partyId: party.id,
    partyName: party.name,
    idempotencyKey: `key-${index}`,
    amountPaise: String(index * 100),
    paymentDate: `2026-11-${day}`,
    method: 'Cash',
    reference: `REF-${index}`,
    notes: '',
    allocations: [],
    status: 'ACTIVE',
    reversalReason: null,
    reversedAt: null,
    createdAt: `2026-11-${day}T10:00:00`,
    ...overrides,
  };
}

/** 29 receipts, newest first (Rust order); receipt 2 is reversed. */
const receipts = Array.from({ length: 29 }, (_, index) =>
  receipt(index + 1, index === 1 ? { status: 'REVERSED' } : {}),
);
// Active total of all 29 except the reversed ₹2.00: ₹435.00 − ₹2.00 = ₹433.00.

function rustList(all: Payment[]) {
  return vi.fn(async (filter: ListFilter) => {
    const matching = all.filter(
      (payment) =>
        (!filter.fromDate || payment.paymentDate >= filter.fromDate) &&
        (!filter.toDate || payment.paymentDate <= filter.toDate),
    );
    return {
      rows: matching.slice(filter.offset, filter.offset + filter.limit),
      totalRows: matching.length,
      activeTotalPaise: matching
        .filter((payment) => payment.status === 'ACTIVE')
        .reduce((sum, payment) => sum + BigInt(payment.amountPaise), 0n)
        .toString(),
    };
  });
}

function renderRegister(all = receipts) {
  const listPayments = rustList(all);
  render(
    <Payments
      api={makeApi({ listPayments })}
      parties={[party]}
      onChanged={vi.fn().mockResolvedValue(undefined)}
    />,
  );
  return listPayments;
}

function history() {
  return screen.getByRole('table', { name: /^Receipts\./ });
}

function bodyRows() {
  return within(history())
    .getAllByRole('row')
    .filter((row) => row.parentElement?.tagName === 'TBODY');
}

function blobText(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob);
  });
}

it('shows one page but totals every matching receipt from Rust', async () => {
  renderRegister();
  const total = await screen.findByRole('row', { name: /Total \(28 active\)/ });
  expect(bodyRows()).toHaveLength(25);
  expect(total.parentElement?.tagName).toBe('TFOOT');
  expect(within(total).getByText('₹433.00')).toBeVisible();
  expect(screen.getByText('29 receipts · Active total ₹433.00')).toBeVisible();
  expect(screen.getByText('Page 1 of 2')).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Next' }));
  expect(bodyRows()).toHaveLength(4);
  expect(within(history()).getByText('Total (28 active)')).toBeVisible();
});

it('lists the bills of a receipt by number, not in the order they were saved', async () => {
  // Rust returns them by internal id.
  const paid = ['XL/000010', 'XL/000002', 'XL/000001'].map((invoiceId) => ({
    invoiceId,
    amountPaise: '100',
  }));
  renderRegister([receipt(3, { allocations: paid })]);
  expect(
    await screen.findByText('XL/000001, XL/000002 +1 more'),
  ).toBeInTheDocument();
});

it('sorts every matching receipt from the column headings', async () => {
  const user = userEvent.setup();
  renderRegister();
  await screen.findByText('Total (28 active)');
  const amount = within(history()).getByRole('columnheader', {
    name: 'Amount',
  });
  expect(amount).toHaveAttribute('aria-sort', 'none');
  expect(
    within(history()).getByRole('columnheader', { name: 'Receipt date' }),
  ).toHaveAttribute('aria-sort', 'descending');
  await user.click(screen.getByRole('button', { name: 'Sort by Amount' }));
  expect(amount).toHaveAttribute('aria-sort', 'ascending');
  expect(within(bodyRows()[0]).getByText('₹1.00')).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Sort by Amount' }));
  expect(amount).toHaveAttribute('aria-sort', 'descending');
  // Highest amount is on page 2 in Rust order; sorting covers every receipt.
  expect(within(bodyRows()[0]).getByText('₹29.00')).toBeVisible();
});

it('sends the chosen date range to Rust and shows its total', async () => {
  const user = userEvent.setup();
  const listPayments = renderRegister();
  await screen.findByText('Total (28 active)');
  await user.selectOptions(
    screen.getByLabelText('Receipt date range'),
    'Choose dates',
  );
  fireEvent.change(screen.getByLabelText('Receipt from date'), {
    target: { value: '2026-11-20' },
  });
  fireEvent.change(screen.getByLabelText('Receipt to date'), {
    target: { value: '2026-11-28' },
  });
  await waitFor(() =>
    expect(listPayments).toHaveBeenLastCalledWith({
      partyId: null,
      fromDate: '2026-11-20',
      toDate: '2026-11-28',
      offset: 0,
      limit: 200,
    }),
  );
  // Receipts 2..10 fall in the range; receipt 2 is reversed.
  expect(await screen.findByText('Total (8 active)')).toBeVisible();
  expect(
    within(screen.getByRole('row', { name: /Total \(8 active\)/ })).getByText(
      '₹52.00',
    ),
  ).toBeVisible();
  expect(screen.getByText('20/11/2026 – 28/11/2026')).toBeVisible();
});

it('uses Today as a Rust date filter', async () => {
  const user = userEvent.setup();
  const listPayments = renderRegister();
  await screen.findByText('Total (28 active)');
  await user.selectOptions(
    screen.getByLabelText('Receipt date range'),
    'Today',
  );
  const today = todayInIndia();
  await waitFor(() =>
    expect(listPayments).toHaveBeenLastCalledWith(
      expect.objectContaining({ fromDate: today, toDate: today }),
    ),
  );
});

it('exports every matching receipt and the total row as CSV', async () => {
  const user = userEvent.setup();
  const blobs: Blob[] = [];
  // Plain assignment: the download helper revokes the URL after the test ends.
  Object.assign(URL, {
    createObjectURL: (blob: Blob) => {
      blobs.push(blob);
      return 'blob:payment-in';
    },
    revokeObjectURL: () => undefined,
  });
  const click = vi
    .spyOn(HTMLAnchorElement.prototype, 'click')
    .mockImplementation(() => undefined);
  renderRegister();
  await screen.findByText('Total (28 active)');
  await user.click(screen.getByRole('button', { name: 'Export CSV' }));
  expect(click).toHaveBeenCalledOnce();
  expect(blobs).toHaveLength(1);
  const lines = (await blobText(blobs[0])).replace(/^\uFEFF/, '').split('\r\n');
  expect(lines).toHaveLength(31);
  expect(lines[0]).toBe(
    '"Sr. No.","Receipt date","Party","Receipt ID","Amount","Method","Reference","Status","Allocations","Source","Notes","Reversed at","Reversal reason"',
  );
  expect(lines[1]).toBe(
    `"1","29/11/2026","${party.name}","receipt-01","1.00","Cash","REF-1","Active","","Desktop","","",""`,
  );
  expect(lines[2]).toContain('"receipt-02","2.00","Cash","REF-2","Reversed"');
  expect(lines[29]).toContain('"receipt-29"');
  expect(lines[30]).toBe(
    '"Total (28 active)","","","","433.00","","","","","","","",""',
  );
});

it('prints every matching receipt, then returns to one page', async () => {
  const user = userEvent.setup();
  let printedRows = 0;
  const print = vi.spyOn(window, 'print').mockImplementation(() => {
    printedRows = bodyRows().length;
  });
  renderRegister();
  await screen.findByText('Total (28 active)');
  expect(bodyRows()).toHaveLength(25);
  await user.click(screen.getByRole('button', { name: 'Print' }));
  await waitFor(() => expect(print).toHaveBeenCalledOnce());
  expect(printedRows).toBe(29);
  await waitFor(() => expect(bodyRows()).toHaveLength(25));
});

it('moves between receipts with ↑ ↓ Home End and opens with Enter', async () => {
  const user = userEvent.setup();
  renderRegister(receipts.slice(0, 3));
  await screen.findByText('Total (2 active)');
  const openers = within(history()).getAllByRole('button', {
    name: 'Print / PDF…',
  });
  openers[0].focus();
  await user.keyboard('{ArrowDown}');
  expect(openers[1]).toHaveFocus();
  await user.keyboard('{End}');
  expect(openers[2]).toHaveFocus();
  await user.keyboard('{ArrowUp}');
  expect(openers[1]).toHaveFocus();
  await user.keyboard('{Home}');
  expect(openers[0]).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(
    await screen.findByRole('dialog', { name: 'Receipt / PDF preview' }),
  ).toBeVisible();
});

it('resizes a column with the keyboard and resets to the normal layout', async () => {
  const user = userEvent.setup();
  renderRegister(receipts.slice(0, 3));
  await screen.findByText('Total (2 active)');
  const table = history();
  expect(table.style.width).toBe('');
  const handle = screen.getByRole('separator', {
    name: 'Resize Party / receipt column',
  });
  handle.focus();
  await user.keyboard('{End}');
  expect(handle).toHaveAttribute('aria-valuenow', '560');
  expect(table).toHaveClass('register-table--sized');
  await user.keyboard('{ArrowLeft}');
  expect(handle).toHaveAttribute('aria-valuenow', '544');
  await user.keyboard('{Home}');
  expect(handle).toHaveAttribute('aria-valuenow', '140');
  // Sort did not change: Home on a resize handle only resizes.
  expect(
    within(table).getByRole('columnheader', { name: 'Receipt date' }),
  ).toHaveAttribute('aria-sort', 'descending');
  await user.click(screen.getByRole('button', { name: 'Reset column widths' }));
  expect(table).not.toHaveClass('register-table--sized');
  expect(table.style.width).toBe('');
});
