import { describe, expect, it } from 'vitest';
import type { ItemStockRow } from '../../../../../packages/contracts';
import {
  checkEntry,
  collectOpeningLines,
  openingStockTemplate,
  parseOpeningQty,
  prefillRate,
  previewOpeningCsv,
  valuePreview,
} from './openingStockModel';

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
});
const cups = row({
  itemId: 'i3',
  itemName: 'Synthetic Cups',
  hasMovements: true,
  hasOpening: true,
  qty: '40',
});
const old = row({ itemId: 'i4', itemName: 'Synthetic Old', active: false });

describe('opening stock numbers', () => {
  it('starts the Cost rate with a newer typed cost, else the last buy', () => {
    expect(prefillRate(foil)).toBe('');
    const bought = row({ purchaseRatePaise: '100' });
    expect(prefillRate(bought)).toBe('1.00');
    expect(prefillRate({ ...bought, typedCostPaise: '108' })).toBe('1.08');
    expect(prefillRate({ ...bought, typedCostPaise: null })).toBe('1.00');
  });

  it('reads Qty by the item precision, like Rust', () => {
    expect(parseOpeningQty('12', 0)).toBe(12000n);
    expect(parseOpeningQty(' 2.5 ', 3)).toBe(2500n);
    expect(parseOpeningQty('0.125', 3)).toBe(125n);
    expect(() => parseOpeningQty('1.5', 0)).toThrow(
      'Qty must be a whole number',
    );
    expect(() => parseOpeningQty('1.2345', 3)).toThrow(
      'Qty allows 3 decimal places',
    );
    for (const bad of ['-1', '1e3', '1.', '.5', 'abc', '1,000'])
      expect(() => parseOpeningQty(bad, 3)).toThrow();
  });

  it('previews value as qty × rate rounded half-up (Rust rounded_product)', () => {
    expect(valuePreview(2400n, '1250')).toBe(3000n);
    // 0.333 × 101 paise = 33.633 → 34 paise; 0.5 × 1 paise = 0.5 → 1 paisa.
    expect(valuePreview(333n, '101')).toBe(34n);
    expect(valuePreview(500n, '1')).toBe(1n);
    expect(valuePreview(499n, '1')).toBe(0n);
  });

  it('blank cost is allowed and marks Cost missing; blank Qty leaves the line out', () => {
    expect(checkEntry(foil, { qty: '', rate: '12.50' })).toEqual({
      kind: 'EMPTY',
    });
    expect(checkEntry(foil, { qty: '10', rate: '' })).toEqual({
      kind: 'OK',
      line: { itemId: 'i1', qty: '10', costRatePaise: null },
      valuePaise: null,
    });
    expect(checkEntry(foil, { qty: '0', rate: '' })).toMatchObject({
      kind: 'ERROR',
      field: 'qty',
    });
    expect(checkEntry(foil, { qty: '0', rate: '5' })).toMatchObject({
      kind: 'OK',
      line: { qty: '0', costRatePaise: '500' },
    });
    expect(checkEntry(foil, { qty: '3', rate: '1.234' })).toMatchObject({
      kind: 'ERROR',
      field: 'rate',
    });
  });

  it('collects only editable, filled lines as decimal strings', () => {
    const result = collectOpeningLines([foil, rice, cups, old], {
      i1: { qty: '10', rate: '' },
      i2: { qty: '2.4', rate: '12.50' },
      i3: { qty: '5', rate: '1' },
      i4: { qty: '5', rate: '1' },
    });
    expect(result.lines).toEqual([
      { itemId: 'i1', qty: '10', costRatePaise: null },
      { itemId: 'i2', qty: '2.4', costRatePaise: '1250' },
    ]);
    expect(result.valuePaise).toBe(3000n);
    expect(result.costMissing).toBe(1);
    expect(result.errors).toEqual([]);
  });
});

describe('opening stock CSV', () => {
  const rows = [foil, rice, cups, old];

  it('template lists only items that can still get opening stock', () => {
    const csv = openingStockTemplate(rows, {
      i2: { qty: '1', rate: '2.00' },
    });
    expect(csv.split('\r\n')).toEqual([
      '﻿"item_id","item_name","unit","qty","cost_rate"',
      '"i1","Synthetic Foil","pcs","",""',
      '"i2","Synthetic Rice","kg","1","2.00"',
    ]);
  });

  it('flags unknown items, duplicates, started or inactive items and bad numbers', () => {
    const preview = previewOpeningCsv(
      [
        'item_id,item_name,qty,cost_rate',
        'i1,,10,',
        ',Synthetic Rice,2.5,12.50',
        'nope,,1,1',
        ',No Such Item,1,1',
        'i1,,4,2',
        'i3,,1,1',
        'i4,,1,1',
        'i2,,1.2345,1',
        ',Synthetic Foil,,9',
        ',,,',
        'nope2,,x,1.999',
      ].join('\n'),
      rows,
    );
    expect(preview.skipped).toBe(1);
    expect(preview.lines.map((line) => [line.fileLine, line.errors])).toEqual([
      [2, []],
      [3, []],
      [4, ['Unknown item ID']],
      [5, ['Unknown item name']],
      [6, ['Listed twice in the file (also line 2)']],
      [7, ['Already started — use Adjust Stock']],
      [8, ['Item is inactive']],
      [
        9,
        [
          'Listed twice in the file (also line 3)',
          'Qty allows 3 decimal places',
        ],
      ],
      [
        12,
        [
          'Unknown item ID',
          'Qty must be a plain number like 12 or 2.5',
          'Cost rate must be rupees like 12 or 12.50',
        ],
      ],
    ]);
    expect(preview.lines[0]).toMatchObject({
      itemId: 'i1',
      valuePaise: null,
    });
    expect(preview.lines[1]).toMatchObject({
      itemId: 'i2',
      valuePaise: 3125n,
    });
  });

  it('refuses a file without the needed columns', () => {
    expect(() => previewOpeningCsv('name,qty\nA,1', rows)).toThrow(
      'Wrong opening stock file',
    );
  });

  it('asks for item_id when two active items share a name', () => {
    const twin = row({ itemId: 'i9', itemName: 'Synthetic Foil' });
    const preview = previewOpeningCsv(
      'item_name,qty,cost_rate\nSynthetic Foil,1,1',
      [foil, twin],
    );
    expect(preview.lines[0].errors).toEqual([
      'Two items have this name; use item_id',
    ]);
  });
});
