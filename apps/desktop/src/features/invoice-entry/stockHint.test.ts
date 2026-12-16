import { describe, expect, it, vi } from 'vitest';
import type {
  BillingApi,
  Item,
  ItemStockList,
  ItemStockRow,
} from '../../../../../packages/contracts';
import {
  formatQtyMilli,
  lineFinalMilli,
  lineStockHints,
  parseQtyMilli,
  savedStockWarning,
  stockNow,
  stockWarningText,
} from './stockHint';

const roll: Item = {
  id: 'foil',
  name: 'Synthetic Foil roll',
  unit: 'roll',
  saleRatePaise: '4875',
  qtyPrecision: 0,
  brand: '',
  packing: '',
};
const kg: Item = {
  ...roll,
  id: 'kg',
  name: 'Synthetic Loose',
  unit: 'kg',
  qtyPrecision: 3,
};
const row = (over: Partial<ItemStockRow>): ItemStockRow => ({
  itemId: roll.id,
  itemName: roll.name,
  unit: roll.unit,
  qtyPrecision: 0,
  active: true,
  qty: '8',
  valuePaise: '0',
  unitCostMillipaise: null,
  costMissing: false,
  hasOpening: true,
  hasMovements: true,
  purchaseRatePaise: null,
  minStock: null,
  ...over,
});
const list = (rows: ItemStockRow[]): ItemStockList => ({
  startDate: '2026-10-01',
  rows,
});
const items = new Map([
  [roll.id, roll],
  [kg.id, kg],
]);

describe('stock hint math (display only)', () => {
  it('parses and formats thousandths with a real minus sign', () => {
    expect(parseQtyMilli('12.5')).toBe(12500n);
    expect(parseQtyMilli('-4')).toBe(-4000n);
    expect(parseQtyMilli('0.125')).toBe(125n);
    expect(parseQtyMilli('1e3')).toBeNull();
    expect(formatQtyMilli(-4000n)).toBe('−4');
    expect(formatQtyMilli(2500n)).toBe('2.5');
    expect(formatQtyMilli(0n)).toBe('0');
  });

  it('uses Packs × Qty and Open Box, and ignores incomplete lines', () => {
    const line = { itemId: roll.id, packs: '', qty: '12', rate: '1.00' };
    expect(lineFinalMilli(line, roll)).toBe(12000n);
    expect(lineFinalMilli({ ...line, packs: '3' }, roll)).toBe(36000n);
    expect(lineFinalMilli({ ...line, qty: '1.5' }, roll)).toBeNull();
    expect(lineFinalMilli({ ...line, qty: '1.25' }, kg)).toBe(1250n);
    expect(lineFinalMilli({ ...line, qty: '' }, roll)).toBeNull();
    expect(lineFinalMilli({ ...line, packs: '0' }, roll)).toBeNull();
  });

  it('shows nothing before stock starts, for Items without stock rows or bills before the start date', () => {
    expect(
      stockNow({ startDate: null, rows: [row({})] }, '2026-10-15'),
    ).toBeNull();
    expect(stockNow(list([row({})]), '2026-09-30')).toBeNull();
    expect(stockNow(list([row({})]), null)).toBeNull();
    const stock = stockNow(
      list([row({}), row({ itemId: kg.id, hasMovements: false, qty: '0' })]),
      '2026-10-01',
    );
    expect(stock?.has(roll.id)).toBe(true);
    expect(stock?.has(kg.id)).toBe(false);
  });

  it('sums the same Item across all lines for the short warning', () => {
    const stock = stockNow(list([row({ qty: '8' })]), '2026-10-15');
    const lines = [
      { itemId: roll.id, packs: '', qty: '5', rate: '1.00' },
      { itemId: kg.id, packs: '', qty: '1', rate: '1.00' },
      { itemId: roll.id, packs: '', qty: '7', rate: '1.00' },
      { itemId: '', packs: '', qty: '1', rate: '0.00' },
    ];
    const hints = lineStockHints(lines, items, stock);
    expect(hints[0]).toEqual({
      now: 'Stock now 8 roll',
      short: 'Short: will be −4 roll',
    });
    expect(hints[2]).toEqual(hints[0]);
    expect(hints[1]).toBeNull();
    expect(hints[3]).toBeNull();
    expect(
      lineStockHints(lines.slice(0, 1), items, stock)[0]?.short,
    ).toBeNull();
    expect(lineStockHints(lines, items, null)).toEqual([
      null,
      null,
      null,
      null,
    ]);
  });

  it('builds one short saved-bill line', () => {
    expect(stockWarningText([])).toBeUndefined();
    expect(
      stockWarningText([
        {
          itemId: roll.id,
          itemName: 'Foil roll',
          unit: 'roll',
          beforeQty: '8',
          afterQty: '-4',
          costStatus: 'ESTIMATED',
        },
      ]),
    ).toBe('Stock now short: Foil roll 8 → −4 roll');
    const many = Array.from({ length: 5 }, (_, n) => ({
      itemId: `i${n}`,
      itemName: `Item ${n}`,
      unit: 'pcs',
      beforeQty: '1',
      afterQty: '-1',
      costStatus: 'ESTIMATED' as const,
    }));
    expect(stockWarningText(many)).toBe(
      'Stock now short: Item 0 1 → −1 pcs; Item 1 1 → −1 pcs; Item 2 1 → −1 pcs; 2 more',
    );
  });

  it('never throws or waits long after a saved bill', async () => {
    const failing = {
      invoiceStockWarnings: vi.fn().mockRejectedValue(new Error('locked')),
    } as unknown as BillingApi;
    await expect(savedStockWarning(failing, 'inv')).resolves.toBeUndefined();
    const hanging = {
      invoiceStockWarnings: vi.fn(() => new Promise(() => undefined)),
    } as unknown as BillingApi;
    await expect(savedStockWarning(hanging, 'inv', 5)).resolves.toBeUndefined();
  });
});
