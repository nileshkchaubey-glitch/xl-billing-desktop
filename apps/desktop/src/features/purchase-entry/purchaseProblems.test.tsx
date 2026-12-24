import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type {
  BillingApi,
  PurchaseInput,
} from '../../../../../packages/contracts';
import { ToastProvider } from '../../components/SaveMessages';
import { item } from '../invoice-entry/InvoiceEditor.fixtures';
import { NewPurchasePage } from './NewPurchasePage';
import { purchaseApi, savedBill, supplier } from './purchaseEntry.fixtures';
import {
  blankPurchaseForm,
  blankPurchaseLine,
  draftInput,
  type PurchaseEditorLine,
  type PurchaseForm,
} from './purchaseModel';
import { explainsTotals, findPurchaseProblems } from './purchaseProblems';

const line: PurchaseEditorLine = {
  itemId: item.id,
  packs: '',
  qty: '5',
  rateKind: 'UNIT',
  rate: '2.00',
};
const good: PurchaseForm = {
  ...blankPurchaseForm('synthetic-key'),
  supplierId: supplier.id,
  billDate: '15/12/2026',
  lines: [line],
};
const field = (name: string) => screen.getByRole('textbox', { name });

/** The page with a kept draft, resumed. */
async function resume(overrides: Partial<BillingApi> = {}, form = good) {
  const api = purchaseApi({
    purchaseDraft: vi.fn().mockResolvedValue(draftInput(form)),
    ...overrides,
  });
  const user = userEvent.setup();
  render(
    <ToastProvider>
      <NewPurchasePage
        api={api}
        parties={[supplier]}
        items={[item]}
        onParty={vi.fn()}
        onItem={vi.fn()}
        onDirty={vi.fn()}
        onBusy={vi.fn()}
        onBack={vi.fn()}
        onNewSale={vi.fn()}
      />
    </ToastProvider>,
  );
  await user.click(await screen.findByRole('button', { name: 'Resume draft' }));
  return { api, user };
}

describe('mistakes on New Purchase and Edit Purchase (#136)', () => {
  it('shows a wrong Qty at its field after Rust refuses it, and keeps what was typed', async () => {
    const createPurchase = vi
      .fn()
      .mockRejectedValueOnce(new Error('Qty must be a plain decimal'))
      .mockImplementation(async (input: PurchaseInput) => savedBill(input));
    const { user } = await resume({ createPurchase });
    const qty = field('Qty 1');
    await user.clear(qty);
    await user.type(qty, 'abc');
    await user.keyboard('{F8}');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Not saved. Qty must be a number, such as 5 or 2.5',
    );
    await waitFor(() => expect(qty).toHaveFocus());
    expect(qty).toHaveAccessibleDescription(/Qty must be a number/);
    expect(qty).toHaveValue('abc');

    await user.clear(qty);
    await user.type(qty, '5');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(qty).not.toHaveAttribute('aria-invalid');
    await user.keyboard('{F8}');
    expect(
      await screen.findByRole('heading', { name: 'Purchase saved' }),
    ).toBeVisible();
    expect(createPurchase.mock.calls[1][0].lines[0].qty).toBe('5');
  });

  it("puts Rust's own words at the field they name, for example a repeated bill no.", async () => {
    const words =
      'Supplier bill no. SB-1 is already saved for Synthetic Supplier in FY 2026-27 (PUR/2026-27/000004). Check the bill, or leave the bill no. blank.';
    const { user } = await resume({
      createPurchase: vi.fn().mockRejectedValue(new Error(words)),
    });
    const billNo = field('Supplier bill no. (optional)');
    await user.type(billNo, 'SB-1');
    await user.click(field('Rate 1'));
    await user.keyboard('{F8}');
    expect(await screen.findByRole('alert')).toHaveTextContent(words);
    await waitFor(() => expect(billNo).toHaveFocus());
    expect(billNo).toHaveAccessibleDescription(
      'This bill no. is already saved.',
    );
    expect(billNo).toHaveValue('SB-1');
    await user.type(billNo, '2');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('gives the focus back to the same field when the save fails for another reason', async () => {
    const { user } = await resume({
      createPurchase: vi.fn().mockRejectedValue(new Error('Database is busy')),
    });
    const rate = field('Rate 1');
    await user.click(rate);
    await user.keyboard('{F9}');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Not saved. Database is busy',
    );
    await waitFor(() => expect(rate).toHaveFocus());
    expect(rate).not.toHaveAttribute('aria-invalid');
  });

  it('moves the red text up when a row above it is removed', async () => {
    const { api, user } = await resume(
      {},
      { ...good, lines: [line, { ...line, rate: 'x' }] },
    );
    await user.keyboard('{F8}');
    expect(field('Rate 2')).toHaveAttribute('aria-invalid', 'true');
    expect(field('Rate 2')).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Remove row 1' }));
    expect(field('Rate 1')).toHaveAttribute('aria-invalid', 'true');
    expect(api.createPurchase).not.toHaveBeenCalled();
  });

  it('does not save a filled row without an Item, then saves it once the Item is chosen (#175)', async () => {
    const { api, user } = await resume(
      {},
      {
        ...good,
        lines: [
          line,
          { ...blankPurchaseLine(), qty: '3', rate: '4.00' },
          blankPurchaseLine(),
        ],
      },
    );
    // The totals show the rows that have an Item, as on New Sale.
    await waitFor(() =>
      expect(screen.getByTestId('purchase-total')).toHaveTextContent('₹10.00'),
    );
    await user.keyboard('{F8}');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Not saved. Choose an Item for this line.',
    );
    const itemBox = screen.getByRole('combobox', { name: 'Item 2' });
    expect(itemBox).toHaveFocus();
    expect(itemBox).toHaveAccessibleDescription(
      /Choose an Item for this line\./,
    );
    expect(
      screen.getByRole('combobox', { name: 'Item 3' }),
    ).not.toHaveAttribute('aria-invalid', 'true');
    expect(field('Qty 2')).toHaveValue('3');
    expect(field('Rate 2')).toHaveValue('4.00');
    expect(api.createPurchase).not.toHaveBeenCalled();

    await user.type(itemBox, item.name);
    await user.keyboard('{Enter}');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await user.keyboard('{F8}');
    expect(
      await screen.findByRole('heading', { name: 'Purchase saved' }),
    ).toBeVisible();
    // The untouched third row is still left out.
    expect(
      vi
        .mocked(api.createPurchase)
        .mock.calls[0][0].lines.map(({ qty, ratePaise }) => [qty, ratePaise]),
    ).toEqual([
      ['5', '200'],
      ['3', '400'],
    ]);
  });
});

describe('findPurchaseProblems', () => {
  const rows = (change: Partial<PurchaseEditorLine>) => ({
    lines: [{ ...line, ...change }],
  });
  it.each<[string, Partial<PurchaseForm>, string[]]>([
    ['a good purchase', {}, []],
    ['an extra empty row', { lines: [line, blankPurchaseLine()] }, []],
    ['no Supplier', { supplierId: '' }, ['supplier']],
    ['a wrong bill date', { billDate: '31/02/2026' }, ['billDate']],
    ['a wrong due date', { dueDate: '1/1/26' }, ['dueDate']],
    ['only an empty row', { lines: [blankPurchaseLine()] }, ['items']],
    [
      'a filled row without an Item',
      { lines: [line, { ...blankPurchaseLine(), qty: '5' }] },
      ['item-1'],
    ],
    [
      'a filled row without an Item as the only one',
      { lines: [blankPurchaseLine(), { ...line, itemId: '' }] },
      ['item-1'],
    ],
    ['a deleted Item', rows({ itemId: 'gone' }), ['item-0']],
    ['wrong Packs', rows({ packs: '0' }), ['packs-0']],
    ['a pack rate without Packs', rows({ rateKind: 'PACK' }), ['packs-0']],
    ['an empty Qty', rows({ qty: '' }), ['qty-0']],
    ['a zero Qty', rows({ qty: '0' }), ['qty-0']],
    ['too many Qty decimals', rows({ qty: '2.5' }), ['qty-0']],
    ['a zero after the point', rows({ qty: '5.0' }), []],
    ['a wrong Rate', rows({ rate: '-1' }), ['rate-0']],
    ['a wrong discount', { discount: 'x' }, ['discount']],
    [
      'a wrong percent',
      { discountKind: 'PERCENT', discount: '5%' },
      ['discount'],
    ],
    ['wrong charges', { otherCharges: 'x' }, ['otherCharges']],
    ['a wrong round-off', { roundOff: '1.00' }, ['roundOff']],
    ['a wrong Paid now', { paidNow: 'x' }, ['paidNow']],
    ['two mistakes', { supplierId: '', paidNow: 'x' }, ['supplier', 'paidNow']],
  ])('finds %s', (_name, change, fields) => {
    expect(
      Object.keys(findPurchaseProblems({ ...good, ...change }, [item], '')),
    ).toEqual(fields);
  });

  // The words come from Rust: domain/purchase.rs and application/purchases.rs.
  it.each([
    ['Due date cannot be before bill date', 'dueDate'],
    ['Discount cannot exceed subtotal', 'discount'],
    ['Discount percent cannot exceed 100', 'discount'],
    ['Paid now cannot be more than the bill total', 'paidNow'],
    ['Purchase changed; reload before retrying', undefined],
  ])('places "%s"', (words, name) => {
    expect(findPurchaseProblems(good, [item], words)).toEqual(
      name ? { [name]: words } : {},
    );
  });

  it('asks for the reason only on Edit Purchase', () => {
    expect(findPurchaseProblems(good, [item], '', ' ')).toEqual({
      reason: 'Enter a reason for this change.',
    });
  });

  it('keeps the reason for missing totals unless a red field explains it', () => {
    expect(explainsTotals({ reason: 'x', supplierBillNo: 'x' })).toBe(false);
    expect(explainsTotals({ 'qty-1': 'x' })).toBe(true);
  });
});
