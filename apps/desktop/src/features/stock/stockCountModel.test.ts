import { describe, expect, it } from 'vitest';
import type { ItemStockRow } from '../../../../../packages/contracts';
import {
  checkCount,
  checkReason,
  collectCount,
  parseCostRate,
  previewCount,
  previewFixCost,
  qtyText,
  signedMoney,
  stockQtyMilli,
  unitCostText,
} from './stockCountModel';

function row(overrides: Partial<ItemStockRow>): ItemStockRow {
  return {
    itemId: 'i1',
    itemName: 'Synthetic Foil',
    unit: 'pkt',
    qtyPrecision: 0,
    active: true,
    qty: '0',
    valuePaise: '0',
    unitCostMillipaise: null,
    costMissing: false,
    hasOpening: true,
    hasMovements: true,
    purchaseRatePaise: null,
    minStock: null,
    ...overrides,
  };
}

// Spec Ex 3 after the fill: 80 pkt worth ₹104.00, average ₹1.30 (130,000 mp).
const foil = row({
  qty: '80',
  valuePaise: '10400',
  unitCostMillipaise: '130000',
});

describe('stock count model', () => {
  it('reads and writes stock qty text', () => {
    expect(stockQtyMilli('-4')).toBe(-4000n);
    expect(stockQtyMilli('2.4')).toBe(2400n);
    expect(qtyText(2400n)).toBe('2.4');
    expect(qtyText(-4000n)).toBe('-4');
    expect(qtyText(0n)).toBe('0');
    expect(signedMoney(1920n)).toBe('+₹19.20');
    expect(signedMoney(-260n)).toBe('-₹2.60');
    expect(unitCostText('130000')).toBe('₹1.30');
    expect(unitCostText('123500')).toBe('₹1.235');
    expect(unitCostText('4800000')).toBe('₹48.00');
    expect(unitCostText(null)).toBe('Cost missing');
  });

  it('previews Ex 3: count 78 of 80 at average ₹1.30 is −₹2.60', () => {
    expect(previewCount(foil, 78_000n)).toEqual({
      qtyChange: -2000n,
      afterQty: 78_000n,
      valueChange: -260n,
      costMissing: false,
    });
    // Count 0 takes exactly the remaining value.
    expect(previewCount(foil, 0n).valueChange).toBe(-10400n);
    // Equal count posts nothing.
    expect(previewCount(foil, 80_000n).qtyChange).toBe(0n);
  });

  it('previews counts from negative stock at the last average (Rust test)', () => {
    // -4 → 0 at last average ₹48 = +₹192.00.
    const short = row({
      qty: '-4',
      valuePaise: '-19200',
      unitCostMillipaise: '4800000',
    });
    expect(previewCount(short, 0n).valueChange).toBe(19200n);
  });

  it('previews added units: given rate, current average, or Cost missing', () => {
    const empty = row({ qty: '0' });
    // 5 × 20.5 paise = 102.5 → 103 (half-up).
    expect(previewCount(empty, 5000n, 20_500n)).toMatchObject({
      valueChange: 103n,
      costMissing: false,
    });
    expect(previewCount(empty, 5000n)).toMatchObject({
      valueChange: 0n,
      costMissing: true,
    });
    expect(previewCount(foil, 82_000n).valueChange).toBe(260n);
    const missing = row({ qty: '10', valuePaise: '0', costMissing: true });
    expect(previewCount(missing, 12_000n)).toMatchObject({
      valueChange: 0n,
      costMissing: true,
    });
  });

  it('previews Fix Cost: positive stock revalued, otherwise only the rate', () => {
    expect(previewFixCost(foil, 135_000n)).toEqual({
      revalued: true,
      newValue: 10800n,
      valueChange: 400n,
    });
    expect(previewFixCost(row({ qty: '-3' }), 135_000n)).toEqual({
      revalued: false,
      newValue: 0n,
      valueChange: 0n,
    });
  });

  it('parses cost rates in rupees with up to 3 decimals into paise text', () => {
    expect(parseCostRate('48')).toEqual({
      paise: '4800',
      millipaise: 4_800_000n,
    });
    expect(parseCostRate('₹ 1.235')).toEqual({
      paise: '123.5',
      millipaise: 123_500n,
    });
    expect(parseCostRate('0.205')).toEqual({
      paise: '20.5',
      millipaise: 20_500n,
    });
    expect(() => parseCostRate('1.2345')).toThrow('Cost rate must be rupees');
    expect(() => parseCostRate('-1')).toThrow('Cost rate must be rupees');
  });

  it('needs a reason, and a note for Other', () => {
    expect(checkReason({ reason: '', note: '' })).toBe('Choose a reason');
    expect(checkReason({ reason: 'OTHER', note: '  ' })).toBe(
      'Reason Other needs a short note',
    );
    expect(
      checkReason({ reason: 'OTHER', note: 'Found in godown' }),
    ).toBeNull();
    expect(checkReason({ reason: 'DAMAGED', note: 'x'.repeat(201) })).toBe(
      'Reason note must be at most 200 characters',
    );
    expect(checkReason({ reason: 'DAMAGED', note: '' })).toBeNull();
  });

  it('collects counted lines only; blank stays unchanged', () => {
    const rice = row({
      itemId: 'i2',
      itemName: 'Synthetic Rice',
      qtyPrecision: 3,
      qty: '2.4',
      valuePaise: '3000',
      unitCostMillipaise: '1250000',
    });
    const fresh = row({ itemId: 'i3', hasMovements: false });
    expect(checkCount(foil, '')).toEqual({ kind: 'EMPTY' });
    expect(checkCount(foil, '7.5')).toEqual({
      kind: 'ERROR',
      message: 'Counted qty must be a whole number',
    });
    const sheet = collectCount([foil, rice, fresh], {
      i1: '78',
      i2: '2.4',
      i3: '5',
    });
    expect(sheet.lines).toEqual([
      { itemId: 'i1', countedQty: '78' },
      { itemId: 'i2', countedQty: '2.4' },
    ]);
    expect(sheet.changed).toBe(1);
    expect(sheet.valueChange).toBe(-260n);
    expect(sheet.errors).toEqual([]);
  });
});
