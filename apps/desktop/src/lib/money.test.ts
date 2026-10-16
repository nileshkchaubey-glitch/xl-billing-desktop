import { describe, expect, it } from 'vitest';
import {
  clientPreview,
  money,
  invoiceSchema,
  parseDisplayDate,
  parseRupees,
  rupees,
  todayInIndia,
} from './money';
import type { Item } from '../../../../packages/contracts';

const item: Item = {
  id: 'i1',
  name: 'Test item',
  unit: 'kg',
  saleRatePaise: '420',
  qtyPrecision: 3,
  brand: '',
  packing: '',
};
describe('exact non-authoritative UI preview', () => {
  it('parses paise without binary floating point and rejects malformed money', () => {
    expect(parseRupees('90071992547409.91')).toBe('9007199254740991');
    expect(rupees('420')).toBe('4.20');
    for (const value of ['-1', '1e3', 'Infinity', '0.001', '1,000', ''])
      expect(() => parseRupees(value)).toThrow();
  });
  it('formats signed statement balances exactly, including less than one rupee', () => {
    expect(rupees('-1')).toBe('-0.01');
    expect(money('-1')).toBe('-₹0.01');
    expect(money('-123456789')).toBe('-₹12,34,567.89');
    expect(rupees('-9223372036854775808')).toBe('-92233720368547758.08');
  });
  it('keeps blank packs loose, multiplies parcels, and rounds half up', () => {
    expect(
      clientPreview(
        [{ itemId: 'i1', packs: '', qty: '25', rate: '4.20' }],
        [item],
        'AMOUNT',
        '0',
        '0',
      ).total,
    ).toBe(10500n);
    expect(
      clientPreview(
        [{ itemId: 'i1', packs: '3', qty: '25', rate: '4.20' }],
        [item],
        'AMOUNT',
        '0',
        '0',
      ).total,
    ).toBe(31500n);
    expect(
      clientPreview(
        [{ itemId: 'i1', packs: '', qty: '0.005', rate: '1' }],
        [item],
        'AMOUNT',
        '0',
        '0',
      ).total,
    ).toBe(1n);
  });
  it('rejects invalid packs, overpayment, discount and precision', () => {
    for (const packs of ['0', '-1', '1.5', '1e9'])
      expect(() =>
        clientPreview(
          [{ itemId: 'i1', packs, qty: '25', rate: '4.20' }],
          [item],
          'AMOUNT',
          '0',
          '0',
        ),
      ).toThrow();
    expect(() =>
      clientPreview(
        [{ itemId: 'i1', packs: '', qty: '1.2345', rate: '4.20' }],
        [item],
        'AMOUNT',
        '0',
        '0',
      ),
    ).toThrow();
    expect(() =>
      clientPreview(
        [{ itemId: 'i1', packs: '', qty: '1', rate: '4.20' }],
        [item],
        'AMOUNT',
        '0',
        '5',
      ),
    ).toThrow(/Received/);
    expect(() =>
      clientPreview(
        [{ itemId: 'i1', packs: '', qty: '1', rate: '4.20' }],
        [item],
        'PERCENT',
        '100.01',
        '0',
      ),
    ).toThrow();
  });
  it('uses the business timezone at the date boundary', () => {
    expect(todayInIndia(new Date('2026-10-14T20:00:00Z'))).toBe('2026-10-15');
  });
  it('preflights the existing Rust UTF-8 notes limit without altering Unicode text', () => {
    const notes = invoiceSchema.shape.notes;
    const boundary = '\u20b9'.repeat(1333) + 'A';
    expect(notes.parse(boundary)).toBe(boundary);
    expect(() => notes.parse(boundary + 'B')).toThrow(/Notes are too long/);
    expect(notes.parse('A'.repeat(2000))).toHaveLength(2000);
    expect(() => notes.parse('A'.repeat(2001))).toThrow();
  });
  it('converts unambiguous Indian display dates to ISO and rejects invalid calendar days', () => {
    expect(parseDisplayDate('15/10/2026')).toBe('2026-10-15');
    expect(parseDisplayDate('29/02/2024')).toBe('2024-02-29');
    for (const value of [
      '29/02/2026',
      '31/04/2026',
      '10/15/2026',
      '2026-10-15',
      '1/2/2026',
    ])
      expect(() => parseDisplayDate(value)).toThrow();
  });
});
