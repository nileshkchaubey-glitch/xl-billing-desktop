import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type {
  BillingApi,
  ItemStockList,
  ItemStockRow,
  StockCorrection,
  StockCountInput,
} from '../../../../../packages/contracts';
import { ToastProvider } from '../../components/SaveMessages';
import { StockCount } from './StockCount';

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
const foil = row({});
const rice = row({
  itemId: 'i2',
  itemName: 'Synthetic Rice',
  unit: 'kg',
  qtyPrecision: 3,
  qty: '2.4',
  valuePaise: '3000',
  unitCostMillipaise: '1250000',
});
const cups = row({
  itemId: 'i3',
  itemName: 'Synthetic Cups',
  unit: 'pcs',
  qty: '0',
  valuePaise: '0',
  unitCostMillipaise: null,
});
const fresh = row({
  itemId: 'i4',
  itemName: 'Synthetic New',
  hasOpening: false,
  hasMovements: false,
  qty: '0',
  valuePaise: '0',
});
const started: ItemStockList = {
  startDate: '2026-12-01',
  rows: [foil, rice, cups, fresh],
};

function counted(input: StockCountInput): StockCorrection {
  return {
    id: 'c9',
    kind: 'COUNT',
    number: 'SC/2026-27/0001',
    businessDate: '2026-12-21',
    reason: 'Count difference',
    createdAt: '2026-12-21T10:00:00Z',
    valueChangePaise: '-260',
    lines: input.lines.map((line, position) => ({
      position,
      itemId: line.itemId,
      itemName: line.itemId,
      unit: 'pkt',
      qty: line.countedQty,
      costRatePaise: null,
      valuePaise: position === 0 ? '-260' : '0',
      costStatus: position === 0 ? 'EXACT' : 'NONE',
      qtyChange: position === 0 ? '-2' : '0',
      beforeQty: '80',
      afterQty: line.countedQty,
      beforeUnitCostMillipaise: '130000',
      afterUnitCostMillipaise: '130000',
    })),
  };
}

const oldFix: StockCorrection = {
  id: 'c1',
  kind: 'FIX_COST',
  number: null,
  businessDate: '2026-12-02',
  reason: 'Opening mistake',
  createdAt: '2026-12-02T10:00:00Z',
  valueChangePaise: '400',
  lines: [
    {
      position: 0,
      itemId: 'i1',
      itemName: 'Synthetic Foil',
      unit: 'pkt',
      qty: '80',
      costRatePaise: '135',
      valuePaise: '400',
      costStatus: 'EXACT',
      qtyChange: '0',
      beforeQty: '80',
      afterQty: '80',
      beforeUnitCostMillipaise: '130000',
      afterUnitCostMillipaise: '135000',
    },
  ],
};

function setup(
  list: ItemStockList,
  save?: BillingApi['saveStockCount'],
  history: StockCorrection[] = [oldFix],
) {
  const saveStockCount = vi.fn(
    save ?? (async (input: StockCountInput) => counted(input)),
  );
  const itemStock = vi.fn().mockResolvedValue(list);
  const listStockCorrections = vi
    .fn()
    .mockResolvedValue({ rows: history, totalRows: history.length });
  const api = {
    itemStock,
    saveStockCount,
    listStockCorrections,
  } as unknown as BillingApi;
  const onBack = vi.fn();
  const onOpenOpeningStock = vi.fn();
  const onDirty = vi.fn();
  render(
    <ToastProvider>
      <StockCount
        api={api}
        onBack={onBack}
        onOpenOpeningStock={onOpenOpeningStock}
        onDirty={onDirty}
      />
    </ToastProvider>,
  );
  return {
    saveStockCount,
    itemStock,
    listStockCorrections,
    onBack,
    onOpenOpeningStock,
    onDirty,
    user: userEvent.setup(),
  };
}

const counter = (name: string) =>
  screen.getByRole('textbox', { name: `Counted ${name}` });

/** The page gives the first line the focus just after the list shows. */
const firstLineInUse = () =>
  waitFor(() => expect(counter('Synthetic Foil')).toHaveFocus());

describe('Stock Count', () => {
  it('before stock starts shows only a link to Opening stock', async () => {
    const { user, onOpenOpeningStock, listStockCorrections } = setup({
      startDate: null,
      rows: [fresh],
    });
    expect(await screen.findByText('Stock has not started yet.')).toBeVisible();
    expect(
      screen.queryByRole('region', { name: 'Stock count items' }),
    ).toBeNull();
    expect(screen.queryByText('Stock corrections')).toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Save stock count' }),
    ).toBeNull();
    expect(listStockCorrections).not.toHaveBeenCalled();
    await user.click(
      screen.getByRole('button', { name: 'Open Opening stock' }),
    );
    expect(onOpenOpeningStock).toHaveBeenCalledTimes(1);
  });

  it('lists items with stock; blank counted stays unchanged; shows difference and value preview', async () => {
    const { user } = setup(started);
    const grid = await screen.findByRole('region', {
      name: 'Stock count items',
    });
    // A name that is cut in a small window shows in full on the mouse (#232).
    for (const name of within(grid).getAllByRole('rowheader'))
      expect(name).toHaveAttribute('title', name.textContent);
    // Items without stock rows are not on the sheet.
    expect(within(grid).queryByText('Synthetic New')).toBeNull();
    await firstLineInUse();
    expect(
      screen.getByText(
        /Value moves at each item's current average cost\. Saved counts cannot be edited; fix a mistake with another correction\. Old bills keep their profit\./,
      ),
    ).toBeVisible();

    const foilRow = within(grid).getByText('Synthetic Foil').closest('tr')!;
    expect(foilRow).toHaveTextContent('80 pkt');
    expect(foilRow).toHaveTextContent('Not counted');
    await user.type(counter('Synthetic Foil'), '78');
    expect(foilRow).toHaveTextContent('-2 pkt');
    expect(foilRow).toHaveTextContent('-₹2.60');
    expect(foilRow).toHaveTextContent('Will be 78');

    // Counted equal to stock: no change, no value.
    await user.type(counter('Synthetic Rice'), '2.4');
    const riceRow = within(grid).getByText('Synthetic Rice').closest('tr')!;
    expect(riceRow).toHaveTextContent('No change');

    // Added units on an item with no cost: Cost missing.
    await user.type(counter('Synthetic Cups'), '5');
    const cupsRow = within(grid).getByText('Synthetic Cups').closest('tr')!;
    expect(cupsRow).toHaveTextContent('+5 pcs');
    expect(within(cupsRow).getByText('Cost missing')).toBeVisible();

    const totals = document.querySelector('.stock-count-actions')!;
    expect(totals).toHaveTextContent('2 items changed');
    expect(totals).toHaveTextContent('3 counted');
    expect(totals).toHaveTextContent('Value change (preview) -₹2.60');
    expect(totals).toHaveTextContent('1 cost missing');

    await user.clear(counter('Synthetic Foil'));
    await user.type(counter('Synthetic Foil'), '7.5');
    expect(foilRow).toHaveTextContent('Counted qty must be a whole number');
    expect(counter('Synthetic Foil')).toHaveAttribute('aria-invalid', 'true');
  });

  it('needs a reason, and a note for Other, before saving', async () => {
    const { user, saveStockCount } = setup(started);
    await user.type(
      await screen.findByRole('textbox', { name: 'Counted Synthetic Foil' }),
      '78',
    );
    await user.click(screen.getByRole('button', { name: 'Save stock count' }));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Not saved. Check the reason.',
    );
    const reason = screen.getByRole('combobox', { name: 'Reason' });
    expect(reason).toHaveFocus();
    expect(reason).toHaveAccessibleDescription(/Choose a reason/);
    expect(reason).toHaveAttribute('aria-invalid', 'true');
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Reason' }),
      'Other',
    );
    await user.keyboard('{F8}');
    expect(screen.getByRole('alert')).toHaveTextContent('Check the reason.');
    const note = screen.getByRole('textbox', { name: 'Note' });
    expect(note).toHaveFocus();
    expect(note).toBeRequired();
    expect(note).toHaveAccessibleDescription('Reason Other needs a short note');
    expect(saveStockCount).not.toHaveBeenCalled();
  });

  it('nothing counted is not saved', async () => {
    const { user, saveStockCount } = setup(started);
    await screen.findByRole('region', { name: 'Stock count items' });
    await user.keyboard('{F8}');
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Type the counted qty for at least one item. Items left blank stay as they are.',
    );
    expect(saveStockCount).not.toHaveBeenCalled();
  });

  it('saves once with decimal strings, reuses the key on retry and takes a new key after a change', async () => {
    let calls = 0;
    const { user, saveStockCount, itemStock, listStockCorrections } = setup(
      started,
      async (input) => {
        calls += 1;
        if (calls === 1) throw new Error('Synthetic Foil is listed twice');
        return counted(input);
      },
    );
    await screen.findByRole('region', { name: 'Stock count items' });
    await firstLineInUse();
    // Enter moves to the next item, then to the reason.
    await user.keyboard('78{Enter}');
    expect(counter('Synthetic Rice')).toHaveFocus();
    await user.keyboard('2.4{Enter}{Enter}');
    expect(screen.getByRole('combobox', { name: 'Reason' })).toHaveFocus();
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Reason' }),
      'Count difference',
    );
    await user.keyboard('{F8}');
    // Rust's message is shown as it is.
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Synthetic Foil is listed twice',
    );
    const first = saveStockCount.mock.calls[0][0];
    expect(first).toEqual({
      idempotencyKey: expect.any(String),
      reason: 'COUNT_DIFFERENCE',
      note: '',
      lines: [
        { itemId: 'i1', countedQty: '78' },
        { itemId: 'i2', countedQty: '2.4' },
      ],
    });

    // Same count again (Ctrl+S): same key.
    await user.keyboard('{Control>}s{/Control}');
    await waitFor(() => expect(saveStockCount).toHaveBeenCalledTimes(2));
    expect(saveStockCount.mock.calls[1][0].idempotencyKey).toBe(
      first.idempotencyKey,
    );
    expect(
      await screen.findByText(
        'Stock count SC/2026-27/0001 saved · 1 item changed · -₹2.60',
      ),
    ).toBeVisible();
    expect(
      await screen.findByText(
        'Last saved: SC/2026-27/0001 · 1 item changed · -₹2.60',
      ),
    ).toBeVisible();
    // Saved lines are cleared and the sheet and the list read again.
    expect(counter('Synthetic Foil')).toHaveValue('');
    expect(itemStock).toHaveBeenCalledTimes(2);
    expect(listStockCorrections).toHaveBeenCalledTimes(2);

    // A new count gets a new key.
    await user.type(counter('Synthetic Foil'), '77');
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Reason' }),
      'Damaged',
    );
    await user.keyboard('{F8}');
    await waitFor(() => expect(saveStockCount).toHaveBeenCalledTimes(3));
    expect(saveStockCount.mock.calls[2][0].idempotencyKey).not.toBe(
      first.idempotencyKey,
    );
  });

  it('changing a line after a failed save uses a new key', async () => {
    const saveStockCount = vi
      .fn<BillingApi['saveStockCount']>()
      .mockRejectedValue(
        new Error('Stock has not started yet. Save opening stock first.'),
      );
    const { user } = setup(started, saveStockCount);
    await user.type(
      await screen.findByRole('textbox', { name: 'Counted Synthetic Foil' }),
      '78',
    );
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Reason' }),
      'Damaged',
    );
    await user.keyboard('{F8}');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Stock has not started yet. Save opening stock first.',
    );
    await user.clear(counter('Synthetic Foil'));
    await user.type(counter('Synthetic Foil'), '79');
    await user.keyboard('{F8}');
    await waitFor(() => expect(saveStockCount).toHaveBeenCalledTimes(2));
    expect(saveStockCount.mock.calls[1][0].idempotencyKey).not.toBe(
      saveStockCount.mock.calls[0][0].idempotencyKey,
    );
    expect(saveStockCount.mock.calls[1][0].lines).toEqual([
      { itemId: 'i1', countedQty: '79' },
    ]);
  });

  it('lists saved corrections newest first with number, kind, reason, items and value', async () => {
    setup(started, undefined, [
      counted({
        idempotencyKey: 'k',
        reason: 'COUNT_DIFFERENCE',
        lines: [
          { itemId: 'i1', countedQty: '78' },
          { itemId: 'i2', countedQty: '2.4' },
        ],
      }),
      oldFix,
    ]);
    const list = await screen.findByRole('region', {
      name: 'Saved stock corrections',
    });
    const rows = within(list).getAllByRole('row').slice(1);
    expect(rows[0]).toHaveTextContent('SC/2026-27/0001 · Stock count');
    expect(rows[0]).toHaveTextContent('21/12/2026');
    expect(rows[0]).toHaveTextContent('Count difference');
    expect(rows[0]).toHaveTextContent('2 items');
    expect(rows[0]).toHaveTextContent('-₹2.60');
    expect(rows[1]).toHaveTextContent('Fix cost');
    expect(rows[1]).toHaveTextContent('Synthetic Foil');
    expect(rows[1]).toHaveTextContent('+₹4.00');
  });

  it('tells the app what is typed; Esc goes back', async () => {
    const { user, onBack, onDirty } = setup(started);
    await screen.findByRole('region', { name: 'Stock count items' });
    expect(onDirty).toHaveBeenLastCalledWith(false);
    await firstLineInUse();
    await user.keyboard('5');
    expect(onDirty).toHaveBeenLastCalledWith(true);
    // The app asks "Discard changes?" (App.stock.test.tsx).
    await user.keyboard('{Escape}');
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});
