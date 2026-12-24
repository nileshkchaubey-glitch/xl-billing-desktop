import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type {
  BillingApi,
  ItemStockList,
  ItemStockRow,
  OpeningStockInput,
  StockCorrection,
} from '../../../../../packages/contracts';
import { ToastProvider } from '../../components/SaveMessages';
import { displayDate, todayInIndia } from '../../lib/money';
import { OpeningStock } from './OpeningStock';

function row(overrides: Partial<ItemStockRow>): ItemStockRow {
  return {
    itemId: 'i1',
    itemName: 'Synthetic Foil',
    unit: 'pcs',
    qtyPrecision: 0,
    active: true,
    qty: '0',
    valuePaise: '0',
    unitCostMillipaise: null,
    costMissing: false,
    hasOpening: false,
    hasMovements: false,
    purchaseRatePaise: null,
    minStock: null,
    ...overrides,
  };
}
const foil = row({});
const rice = row({
  itemId: 'i2',
  itemName: 'Synthetic Rice',
  unit: 'kg',
  qtyPrecision: 3,
  purchaseRatePaise: '1250',
});
const cups = row({
  itemId: 'i3',
  itemName: 'Synthetic Cups',
  hasOpening: true,
  hasMovements: true,
  qty: '40',
  valuePaise: '4000',
});
function csvFile(csv: string): File {
  const file = new File([csv], 'stock.csv', { type: 'text/csv' });
  Object.defineProperty(file, 'text', { value: async () => csv });
  return file;
}
const hidden = row({ itemId: 'i4', itemName: 'Synthetic Old', active: false });

function correction(input: OpeningStockInput): StockCorrection {
  return {
    id: 'c1',
    kind: 'OPENING',
    number: null,
    valueChangePaise: '0',
    businessDate: input.startDate,
    reason: 'Opening stock',
    createdAt: '2026-12-16T10:00:00Z',
    lines: input.lines.map((line, position) => ({
      position,
      itemId: line.itemId,
      itemName: line.itemId,
      unit: 'pcs',
      qty: line.qty,
      costRatePaise: line.costRatePaise ?? null,
      valuePaise: line.costRatePaise ? '3000' : '0',
      costStatus: line.costRatePaise ? 'EXACT' : 'MISSING',
      qtyChange: line.qty,
      beforeQty: '0',
      afterQty: line.qty,
      beforeUnitCostMillipaise: null,
      afterUnitCostMillipaise: null,
    })),
  };
}

function setup(list: ItemStockList, save?: BillingApi['saveOpeningStock']) {
  const saveOpeningStock = vi.fn(
    save ?? (async (input: OpeningStockInput) => correction(input)),
  );
  const itemStock = vi.fn().mockResolvedValue(list);
  const api = { itemStock, saveOpeningStock } as unknown as BillingApi;
  const onBack = vi.fn();
  const onDirty = vi.fn();
  render(
    <ToastProvider>
      <OpeningStock api={api} onBack={onBack} onDirty={onDirty} />
    </ToastProvider>,
  );
  return {
    saveOpeningStock,
    itemStock,
    onBack,
    onDirty,
    user: userEvent.setup(),
  };
}

const notStarted: ItemStockList = {
  startDate: null,
  rows: [cups, foil, hidden, rice],
};

describe('Opening stock', () => {
  it('asks for a start date before stock starts and refuses a future date', async () => {
    const { user, saveOpeningStock } = setup(notStarted);
    const date = await screen.findByRole('textbox', {
      name: 'Stock start date',
    });
    expect(date).toHaveValue(displayDate(todayInIndia()));
    expect(date).toHaveFocus();
    expect(date).toHaveAccessibleDescription(
      /Count your shop just before this date\. Sales before it do not reduce stock\./,
    );
    await user.type(
      screen.getByRole('textbox', { name: 'Qty Synthetic Foil' }),
      '5',
    );

    const tomorrow = todayInIndia(new Date(Date.now() + 36 * 3600 * 1000));
    await user.clear(date);
    await user.type(date, displayDate(tomorrow));
    await user.click(
      screen.getByRole('button', { name: 'Save opening stock' }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Not saved. Check the stock start date.',
    );
    expect(date).toHaveAccessibleDescription(
      /Stock start date cannot be after today/,
    );
    expect(date).toHaveAttribute('aria-invalid', 'true');
    expect(date).toHaveFocus();

    await user.clear(date);
    await user.type(date, '2026-12-01');
    await user.click(
      screen.getByRole('button', { name: 'Save opening stock' }),
    );
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Check the stock start date.',
    );
    expect(date).toHaveAccessibleDescription(
      /Enter dates in DD\/MM\/YYYY format/,
    );
    expect(saveOpeningStock).not.toHaveBeenCalled();
  });

  it('shows only active items, started items read-only, blank cost as Cost missing', async () => {
    const { user } = setup(notStarted);
    const grid = await screen.findByRole('region', {
      name: 'Opening stock items',
    });
    expect(within(grid).queryByText('Synthetic Old')).toBeNull();
    // A name that is cut in a small window shows in full on the mouse (#232).
    for (const name of within(grid).getAllByRole('rowheader'))
      expect(name).toHaveAttribute('title', name.textContent);
    const started = within(grid).getByText('Synthetic Cups').closest('tr')!;
    expect(within(started).queryByRole('textbox')).toBeNull();
    expect(started).toHaveTextContent('40');
    expect(started).toHaveTextContent('Already started');
    expect(started).toHaveTextContent('use Adjust Stock');

    // Last buy rate is prefilled; blank Qty is not a line yet.
    expect(
      screen.getByRole('textbox', { name: 'Cost rate Synthetic Rice' }),
    ).toHaveValue('12.50');
    await user.type(
      screen.getByRole('textbox', { name: 'Qty Synthetic Foil' }),
      '10',
    );
    const foilRow = within(grid).getByText('Synthetic Foil').closest('tr')!;
    expect(within(foilRow).getByText('Cost missing')).toBeVisible();
    expect(foilRow).toHaveTextContent('—');

    await user.type(
      screen.getByRole('textbox', { name: 'Qty Synthetic Rice' }),
      '2.4',
    );
    const riceRow = within(grid).getByText('Synthetic Rice').closest('tr')!;
    expect(riceRow).toHaveTextContent('₹30.00');
    expect(screen.getByText(/items? to save/).parentElement).toHaveTextContent(
      '2 items to save',
    );
    expect(screen.getByText('1 cost missing')).toBeVisible();

    await user.type(
      screen.getByRole('textbox', { name: 'Qty Synthetic Foil' }),
      '.5',
    );
    expect(foilRow).toHaveTextContent('Qty must be a whole number');
    expect(
      screen.getByRole('textbox', { name: 'Qty Synthetic Foil' }),
    ).toHaveAttribute('aria-invalid', 'true');
  });

  it('shows the start date read-only once stock has started', async () => {
    setup({ startDate: '2026-12-01', rows: [cups, foil] });
    expect(
      await screen.findByText('Stock started on 01/12/2026.'),
    ).toBeVisible();
    expect(
      screen.queryByRole('textbox', { name: 'Stock start date' }),
    ).toBeNull();
    // Focus starts on the first Qty that can still be entered.
    expect(
      screen.getByRole('textbox', { name: 'Qty Synthetic Foil' }),
    ).toHaveFocus();
  });

  it('saves all filled lines once with decimal strings and reuses the key on retry', async () => {
    let calls = 0;
    const { user, saveOpeningStock, itemStock } = setup(
      notStarted,
      async (input) => {
        calls += 1;
        if (calls === 1) throw new Error('Synthetic Rice is listed twice');
        return correction(input);
      },
    );
    const qty = await screen.findByRole('textbox', {
      name: 'Qty Synthetic Foil',
    });
    // Enter moves Qty → Cost rate → next item's Qty → Save.
    await user.click(qty);
    await user.type(qty, '10{Enter}');
    expect(
      screen.getByRole('textbox', { name: 'Cost rate Synthetic Foil' }),
    ).toHaveFocus();
    await user.keyboard('{Enter}');
    const riceQty = screen.getByRole('textbox', { name: 'Qty Synthetic Rice' });
    expect(riceQty).toHaveFocus();
    await user.keyboard('2.4{Enter}{Enter}');
    const save = screen.getByRole('button', { name: 'Save opening stock' });
    expect(save).toHaveFocus();
    // An Enter that is still held does not press Save (#231).
    expect(fireEvent.keyDown(save, { key: 'Enter', repeat: true })).toBe(false);

    await user.keyboard('{F8}');
    // Rust's message is shown as it is.
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Synthetic Rice is listed twice',
    );
    expect(saveOpeningStock).toHaveBeenCalledTimes(1);
    const first = saveOpeningStock.mock.calls[0][0];
    expect(first).toEqual({
      idempotencyKey: expect.any(String),
      startDate: todayInIndia(),
      lines: [
        { itemId: 'i1', qty: '10', costRatePaise: null },
        { itemId: 'i2', qty: '2.4', costRatePaise: '1250' },
      ],
    });

    // Same lines again (Ctrl+S): same request key, so no double posting.
    await user.keyboard('{Control>}s{/Control}');
    await waitFor(() => expect(saveOpeningStock).toHaveBeenCalledTimes(2));
    expect(saveOpeningStock.mock.calls[1][0].idempotencyKey).toBe(
      first.idempotencyKey,
    );
    expect(
      await screen.findByText(
        'Opening stock saved · 2 items · ₹30.00 · 1 cost missing',
      ),
    ).toBeVisible();
    expect(itemStock).toHaveBeenCalledTimes(2);
    expect(
      await screen.findByText('Last saved: 2 items · ₹30.00 · 1 cost missing'),
    ).toBeVisible();

    // Nothing new is typed: F8 again saves nothing and keeps the message.
    await user.keyboard('{F8}');
    expect(saveOpeningStock).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).toBeNull();
    // The next change takes "Last saved" away.
    await user.type(qty, '7');
    expect(screen.queryByText(/^Last saved/)).toBeNull();
  });

  it('uses a new key when the lines change after a failed save', async () => {
    const { user, saveOpeningStock } = setup(notStarted, async () => {
      throw new Error('Synthetic database is busy');
    });
    const qty = await screen.findByRole('textbox', {
      name: 'Qty Synthetic Foil',
    });
    await user.type(qty, '10');
    await user.keyboard('{F8}');
    await screen.findByRole('alert');
    await user.type(qty, '1');
    await user.keyboard('{F8}');
    await waitFor(() => expect(saveOpeningStock).toHaveBeenCalledTimes(2));
    const [[first], [second]] = saveOpeningStock.mock.calls;
    expect(second.lines[0].qty).toBe('101');
    expect(second.idempotencyKey).not.toBe(first.idempotencyKey);
  });

  it('does not call Rust with a bad line and points to it', async () => {
    const { user, saveOpeningStock } = setup(notStarted);
    await user.type(
      await screen.findByRole('textbox', { name: 'Qty Synthetic Rice' }),
      '1.2345',
    );
    await user.click(
      screen.getByRole('button', { name: 'Save opening stock' }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Synthetic Rice: Qty allows 3 decimal places',
    );
    await waitFor(() =>
      expect(
        screen.getByRole('textbox', { name: 'Qty Synthetic Rice' }),
      ).toHaveFocus(),
    );
    expect(saveOpeningStock).not.toHaveBeenCalled();
  });

  it('previews a CSV, flags errors, and fills the grid only after confirm', async () => {
    const { user, saveOpeningStock } = setup(notStarted);
    const input = await screen.findByLabelText(
      'Import opening stock CSV for preview',
    );
    await user.upload(
      input,
      csvFile('item_id,item_name,qty,cost_rate\ni1,,4,\nnope,,1,1\ni1,,2,x\n'),
    );
    let dialog = await screen.findByRole('dialog', {
      name: 'Check the CSV before using it',
    });
    expect(dialog).toHaveTextContent('1 ready · 2 with errors');
    expect(dialog).toHaveTextContent('Unknown item ID');
    expect(dialog).toHaveTextContent('Listed twice in the file (also line 2)');
    expect(
      within(dialog).getByRole('button', { name: 'Use 3 lines' }),
    ).toBeDisabled();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    await user.upload(
      input,
      csvFile(
        'item_name,qty,cost_rate\nSynthetic Foil,4,\nSynthetic Rice,2.4,12.50\n',
      ),
    );
    dialog = await screen.findByRole('dialog', {
      name: 'Check the CSV before using it',
    });
    expect(within(dialog).getByText('Cost missing')).toBeVisible();
    expect(dialog).toHaveTextContent('₹30.00');
    expect(saveOpeningStock).not.toHaveBeenCalled();
    await user.click(
      within(dialog).getByRole('button', { name: 'Use 2 lines' }),
    );
    expect(
      screen.getByRole('textbox', { name: 'Qty Synthetic Foil' }),
    ).toHaveValue('4');
    expect(
      screen.getByRole('textbox', { name: 'Qty Synthetic Rice' }),
    ).toHaveValue('2.4');
    expect(screen.getByText(/Nothing is saved yet/)).toBeVisible();
    expect(saveOpeningStock).not.toHaveBeenCalled();
  });

  it('tells the app what is typed; Esc and Cancel go back', async () => {
    const { user, onBack, onDirty } = setup(notStarted);
    const qty = await screen.findByRole('textbox', {
      name: 'Qty Synthetic Foil',
    });
    expect(onDirty).toHaveBeenLastCalledWith(false);
    await user.keyboard('{Escape}');
    expect(onBack).toHaveBeenCalledTimes(1);

    // The app asks "Discard changes?" (App.stock.test.tsx).
    await user.type(qty, '3');
    expect(onDirty).toHaveBeenLastCalledWith(true);
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onBack).toHaveBeenCalledTimes(2);
    await user.clear(qty);
    expect(onDirty).toHaveBeenLastCalledWith(false);
  });

  it('is not dirty after a save when the list cannot be read again', async () => {
    const { user, itemStock, onDirty } = setup(notStarted);
    const date = await screen.findByRole('textbox', {
      name: 'Stock start date',
    });
    await user.clear(date);
    await user.type(date, '01/12/2026');
    await user.type(
      screen.getByRole('textbox', { name: 'Qty Synthetic Foil' }),
      '5',
    );
    expect(onDirty).toHaveBeenLastCalledWith(true);
    itemStock.mockRejectedValueOnce(new Error('Synthetic database is busy'));
    await user.keyboard('{F8}');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The opening stock is saved, but the list is old. Open this page again.',
    );
    expect(onDirty).toHaveBeenLastCalledWith(false);
  });

  it('finds an item from the search box and clears the search', async () => {
    const { user } = setup(notStarted);
    const search = await screen.findByRole('textbox', { name: 'Search items' });
    await user.type(search, 'rice');
    expect(screen.getByText('1 of 3 items')).toBeVisible();
    await user.keyboard('{ArrowDown}');
    expect(
      screen.getByRole('textbox', { name: 'Qty Synthetic Rice' }),
    ).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(screen.getByText('3 of 3 items')).toBeVisible();
  });
});
