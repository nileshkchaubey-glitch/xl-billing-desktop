import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type {
  BillingApi,
  FixCostInput,
  Item,
  ItemStockList,
  ItemStockRow,
  StockAdjustInput,
  StockCorrection,
} from '../../../../../packages/contracts';
import { ToastProvider } from '../../components/SaveMessages';
import { ItemRegister } from '../masters/ItemRegister';
import { ItemStockActions } from './StockCorrectionDialogs';

function item(id: string, name: string, unit = 'pkt'): Item {
  return {
    id,
    name,
    unit,
    saleRatePaise: '1800',
    qtyPrecision: 0,
    brand: '',
    packing: '',
  };
}
const items = [
  item('i1', 'Synthetic Foil'),
  item('i2', 'Synthetic Cups', 'pcs'),
  item('i3', 'Synthetic Old'),
];
function row(overrides: Partial<ItemStockRow>): ItemStockRow {
  return {
    itemId: 'i1',
    itemName: 'Synthetic Foil',
    unit: 'pkt',
    qtyPrecision: 0,
    active: true,
    qty: '80',
    valuePaise: '10400',
    unitCostMillipaise: '130000',
    costMissing: false,
    hasOpening: true,
    hasMovements: true,
    purchaseRatePaise: null,
    minStock: null,
    ...overrides,
  };
}
const started: ItemStockList = {
  startDate: '2026-12-01',
  rows: [
    row({}),
    row({
      itemId: 'i2',
      itemName: 'Synthetic Cups',
      unit: 'pcs',
      qty: '0',
      valuePaise: '0',
      unitCostMillipaise: null,
      hasMovements: false,
      hasOpening: false,
    }),
    row({ itemId: 'i3', itemName: 'Synthetic Old', active: false }),
  ],
};

function result(
  kind: 'ADJUST' | 'FIX_COST',
  overrides: Partial<StockCorrection['lines'][number]>,
  valueChangePaise: string,
): StockCorrection {
  return {
    id: 'c1',
    kind,
    number: null,
    businessDate: '2026-12-21',
    reason: 'Damaged',
    createdAt: '2026-12-21T10:00:00Z',
    valueChangePaise,
    lines: [
      {
        position: 0,
        itemId: 'i1',
        itemName: 'Synthetic Foil',
        unit: 'pkt',
        qty: '78',
        costRatePaise: null,
        valuePaise: valueChangePaise,
        costStatus: 'EXACT',
        qtyChange: '-2',
        beforeQty: '80',
        afterQty: '78',
        beforeUnitCostMillipaise: '130000',
        afterUnitCostMillipaise: '130000',
        ...overrides,
      },
    ],
  };
}

function setup(
  list: ItemStockList = started,
  apiOverrides: Partial<BillingApi> = {},
) {
  const adjustStock = vi.fn(async (input: StockAdjustInput) =>
    result('ADJUST', { afterQty: input.countedQty }, '-260'),
  );
  const fixCost = vi.fn(async (input: FixCostInput) =>
    result(
      'FIX_COST',
      {
        qty: '80',
        qtyChange: '0',
        afterQty: '80',
        costRatePaise: input.costRatePaise,
        afterUnitCostMillipaise: '135000',
      },
      '400',
    ),
  );
  const itemStock = vi.fn().mockResolvedValue(list);
  const api = {
    itemStock,
    adjustStock,
    fixCost,
    ...apiOverrides,
  } as unknown as BillingApi;
  render(
    <ItemStockActions api={api} items={items}>
      {(rowActions) => (
        <ItemRegister
          items={items}
          search=""
          onSearch={() => {}}
          onAddItem={() => {}}
          rowActions={rowActions}
        />
      )}
    </ItemStockActions>,
    { wrapper: ToastProvider },
  );
  return { api, adjustStock, fixCost, itemStock, user: userEvent.setup() };
}

describe('Adjust stock and Fix cost from Items', () => {
  it('shows the buttons only after stock has started, for active items', async () => {
    const itemStock = vi.fn().mockResolvedValue({ startDate: null, rows: [] });
    render(
      <ItemStockActions
        api={{ itemStock } as unknown as BillingApi}
        items={items}
      >
        {(rowActions) => (
          <ItemRegister
            items={items}
            search=""
            onSearch={() => {}}
            onAddItem={() => {}}
            rowActions={rowActions}
          />
        )}
      </ItemStockActions>,
      { wrapper: ToastProvider },
    );
    await waitFor(() => expect(itemStock).toHaveBeenCalled());
    expect(
      screen.queryByRole('button', { name: /^Adjust stock for/ }),
    ).toBeNull();
  });

  it('Adjust stock: Esc closes and returns focus; reason required; Enter submits with decimal strings', async () => {
    const { user, adjustStock, itemStock } = setup();
    const open = await screen.findByRole('button', {
      name: 'Adjust stock for Synthetic Foil',
    });
    expect(
      screen.getByRole('button', { name: 'Fix cost for Synthetic Foil' }),
    ).toBeVisible();
    expect(
      screen.getByRole('button', { name: 'Adjust stock for Synthetic Cups' }),
    ).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Adjust stock for Synthetic Old' }),
    ).toBeNull();

    await user.click(open);
    let dialog = screen.getByRole('dialog', {
      name: 'Adjust stock: Synthetic Foil',
    });
    expect(
      within(dialog).getByRole('textbox', { name: 'Counted qty (pkt)' }),
    ).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(open).toHaveFocus();

    await user.keyboard('{Enter}');
    dialog = screen.getByRole('dialog', {
      name: 'Adjust stock: Synthetic Foil',
    });
    expect(dialog).toHaveTextContent('In app now: 80 pkt · value ₹104.00');
    const qty = within(dialog).getByRole('textbox', {
      name: 'Counted qty (pkt)',
    });
    // Same as stock: nothing to adjust.
    await user.type(qty, '80{Enter}');
    expect(qty).toHaveAccessibleDescription(
      'Stock is already 80 pkt. Nothing to adjust.',
    );
    expect(within(dialog).getByRole('alert')).toHaveTextContent(
      'Not saved. Check the fields in red.',
    );
    await user.clear(qty);
    await user.type(qty, '78');
    expect(dialog).toHaveTextContent(
      '80 → 78 pkt · value change -₹2.60 (preview)',
    );
    // Removing units needs no cost rate.
    expect(
      within(dialog).queryByRole('textbox', { name: /Cost rate/ }),
    ).toBeNull();
    await user.keyboard('{Enter}');
    const reason = within(dialog).getByRole('combobox', { name: 'Reason' });
    expect(reason).toHaveAccessibleDescription('Choose a reason');
    expect(reason).toHaveFocus();
    await user.selectOptions(reason, 'Other');
    await user.keyboard('{Enter}');
    const note = within(dialog).getByRole('textbox', { name: 'Note' });
    expect(note).toHaveAccessibleDescription('Reason Other needs a short note');
    expect(note).toHaveFocus();
    expect(adjustStock).not.toHaveBeenCalled();
    // Another reason needs no note: the old mistake goes away.
    await user.selectOptions(reason, 'Damaged');
    expect(note).not.toHaveAttribute('aria-invalid');
    expect(within(dialog).queryByRole('alert')).toBeNull();
    // Enter on the select submits too.
    reason.focus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(adjustStock).toHaveBeenCalledTimes(1));
    expect(adjustStock.mock.calls[0][0]).toEqual({
      idempotencyKey: expect.any(String),
      itemId: 'i1',
      countedQty: '78',
      costRatePaise: null,
      reason: 'DAMAGED',
      note: '',
    });
    expect(
      await screen.findByText(
        'Stock adjusted: Synthetic Foil 80 → 78 pkt · value change -₹2.60',
      ),
    ).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();
    // Stock is read again so the next dialog starts from the new numbers.
    expect(itemStock).toHaveBeenCalledTimes(2);
  });

  it('Adjust stock: adding units to an item with no cost asks for a cost rate; Rust errors shown; retry reuses the key', async () => {
    let calls = 0;
    const adjustStock = vi.fn(async (input: StockAdjustInput) => {
      calls += 1;
      if (calls === 1) throw new Error('Synthetic Cups: lost reply');
      return result('ADJUST', { afterQty: input.countedQty }, '103');
    });
    const { user } = setup(started, { adjustStock });
    await user.click(
      await screen.findByRole('button', {
        name: 'Adjust stock for Synthetic Cups',
      }),
    );
    const dialog = screen.getByRole('dialog', {
      name: 'Adjust stock: Synthetic Cups',
    });
    await user.keyboard('5');
    const rate = within(dialog).getByRole('textbox', {
      name: 'Cost rate ₹ / pcs for added units (optional)',
    });
    expect(rate).toHaveAccessibleDescription(
      'This item has no cost yet. Type a cost rate, or leave it blank to keep it Cost missing.',
    );
    expect(dialog).toHaveTextContent('Cost missing');
    await user.type(rate, '1.2345');
    await user.selectOptions(
      within(dialog).getByRole('combobox', { name: 'Reason' }),
      'Count difference',
    );
    await user.click(
      within(dialog).getByRole('button', { name: 'Save adjustment' }),
    );
    expect(rate).toHaveAccessibleDescription(
      /Cost rate must be rupees like 12, 12.5 or 0.335/,
    );
    expect(rate).toHaveFocus();
    await user.clear(rate);
    await user.type(rate, '0.205');
    expect(dialog).toHaveTextContent(
      '0 → 5 pcs · value change +₹1.03 (preview)',
    );
    await user.type(rate, '{Enter}');
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Synthetic Cups: lost reply',
    );
    expect(adjustStock.mock.calls[0][0]).toMatchObject({
      itemId: 'i2',
      countedQty: '5',
      costRatePaise: '20.5',
      reason: 'COUNT_DIFFERENCE',
    });
    await user.click(
      within(dialog).getByRole('button', { name: 'Save adjustment' }),
    );
    await waitFor(() => expect(adjustStock).toHaveBeenCalledTimes(2));
    expect(adjustStock.mock.calls[1][0].idempotencyKey).toBe(
      adjustStock.mock.calls[0][0].idempotencyKey,
    );
  });

  it('Fix cost: shows the new stock value, needs a reason and saves the rate in paise', async () => {
    const { user, fixCost } = setup();
    const open = await screen.findByRole('button', {
      name: 'Fix cost for Synthetic Foil',
    });
    await user.click(open);
    const dialog = screen.getByRole('dialog', {
      name: 'Fix cost: Synthetic Foil',
    });
    const rate = within(dialog).getByRole('textbox', {
      name: 'New average cost ₹ / pkt',
    });
    expect(rate).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(rate).toHaveAccessibleDescription(/Type the new average cost\./);
    await user.type(rate, '1.35');
    expect(dialog).toHaveTextContent(
      'Stock value becomes ₹108.00 (+₹4.00, preview); past bills do not change.',
    );
    await user.keyboard('{Enter}');
    expect(
      within(dialog).getByRole('combobox', { name: 'Reason' }),
    ).toHaveAccessibleDescription('Choose a reason');
    await user.selectOptions(
      within(dialog).getByRole('combobox', { name: 'Reason' }),
      'Opening mistake',
    );
    await user.type(
      within(dialog).getByRole('textbox', { name: 'Note (optional)' }),
      'Typed wrong rate{Enter}',
    );
    await waitFor(() => expect(fixCost).toHaveBeenCalledTimes(1));
    expect(fixCost.mock.calls[0][0]).toEqual({
      idempotencyKey: expect.any(String),
      itemId: 'i1',
      costRatePaise: '135',
      reason: 'OPENING_MISTAKE',
      note: 'Typed wrong rate',
    });
    expect(
      await screen.findByText(
        'Cost fixed: Synthetic Foil average ₹1.35 / pkt · value change +₹4.00',
      ),
    ).toBeVisible();
    expect(open).toHaveFocus();
  });

  it('Fix cost on zero stock only sets the rate', async () => {
    const { user } = setup();
    await user.click(
      await screen.findByRole('button', {
        name: 'Fix cost for Synthetic Cups',
      }),
    );
    await user.keyboard('2');
    expect(
      screen.getByRole('dialog', { name: 'Fix cost: Synthetic Cups' }),
    ).toHaveTextContent(
      'Stock is 0 pcs: only the rate for future sales changes. Past bills do not change.',
    );
  });
});
