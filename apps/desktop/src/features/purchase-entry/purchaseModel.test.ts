import { describe, expect, it } from 'vitest';
import type { ItemPurchaseRates } from '../../../../../packages/contracts';
import {
  blankPurchaseForm,
  buildPurchase,
  draftInput,
  formFromDraft,
  lastBuyHint,
  purchaseSignature,
  purchaseToSave,
  roundOffPaise,
  signedMoney,
  type PurchaseForm,
} from './purchaseModel';

function form(change: Partial<PurchaseForm> = {}): PurchaseForm {
  return {
    ...blankPurchaseForm('key-1'),
    supplierId: 'sup1',
    billDate: '16/12/2026',
    lines: [
      { itemId: 'i1', packs: '10', qty: '50', rateKind: 'UNIT', rate: '1.37' },
      { itemId: '', packs: '', qty: '1', rateKind: 'UNIT', rate: '0.00' },
      { itemId: 'i2', packs: '', qty: '12', rateKind: 'PACK', rate: '48.75' },
    ],
    ...change,
  };
}

const rates = (unitRatePaise: string): ItemPurchaseRates => ({
  itemId: 'i1',
  lastRatePaise: unitRatePaise,
  history: [
    {
      purchaseId: 'p1',
      purchaseNumber: 'PUR/2026-27/000001',
      billDate: '2026-12-01',
      supplierName: 'Synthetic Supplier',
      finalQty: '500',
      unit: 'pcs',
      rateKind: 'UNIT',
      ratePaise: unitRatePaise,
      unitRatePaise,
    },
  ],
});

describe('purchase form model', () => {
  it('builds the Rust input, skips blank rows and maps rows back', () => {
    const { input, rows } = buildPurchase(
      form({
        discountKind: 'PERCENT',
        discount: '2',
        otherChargesLabel: ' Freight ',
        otherCharges: '150',
        roundOff: '0.40',
        dueDate: '31/12/2026',
      }),
    );
    expect(rows).toEqual([0, 2]);
    expect(input).toEqual({
      idempotencyKey: 'key-1',
      supplierId: 'sup1',
      supplierBillNo: '',
      billDate: '2026-12-16',
      dueDate: '2026-12-31',
      notes: '',
      lines: [
        {
          itemId: 'i1',
          packs: '10',
          qty: '50',
          rateKind: 'UNIT',
          ratePaise: '137',
        },
        {
          itemId: 'i2',
          packs: '',
          qty: '12',
          rateKind: 'PACK',
          ratePaise: '4875',
        },
      ],
      discount: { kind: 'PERCENT', value: '2' },
      otherChargesLabel: 'Freight',
      otherChargesPaise: '15000',
      roundOffPaise: '40',
    });
  });

  it('refuses what React can check before asking Rust', () => {
    expect(() => buildPurchase(form({ supplierId: '' }))).toThrow(
      'Select a Supplier',
    );
    expect(() => buildPurchase(form({ billDate: '31/02/2026' }))).toThrow(
      'valid calendar date',
    );
    expect(() => buildPurchase(form({ lines: [form().lines[1]] }))).toThrow(
      'Add at least one Item',
    );
    expect(() =>
      buildPurchase(
        form({
          lines: [{ ...form().lines[0], rate: '1.375' }],
        }),
      ),
    ).toThrow('Row 1: Rate');
    expect(() => buildPurchase(form({ roundOff: '1.00' }))).toThrow(
      'Round-off must be between -0.99 and 0.99',
    );
  });

  it('does not save while a row has something typed but no Item (#175)', () => {
    const [first, blank] = form().lines;
    const withRow = (change: Partial<typeof blank>) =>
      form({ lines: [first, { ...blank, ...change }] });
    for (const typed of [
      { packs: '2' },
      { qty: '5' },
      { qty: '0' },
      { rate: '12.50' },
      { rate: 'x' },
    ])
      expect(() => purchaseToSave(withRow(typed))).toThrow(
        'Row 2: Choose an Item for this line.',
      );
    // Nothing typed: the row is left out, as before.
    for (const empty of [
      {},
      { qty: '', rate: '' },
      { packs: ' ', rate: '0' },
      { rateKind: 'PACK' as const },
    ])
      expect(purchaseToSave(withRow(empty)).lines).toEqual([
        {
          itemId: 'i1',
          packs: '10',
          qty: '50',
          rateKind: 'UNIT',
          ratePaise: '137',
        },
      ]);
  });

  it('reads round-off as signed paise between -99 and 99', () => {
    expect(roundOffPaise('0.40')).toBe('40');
    expect(roundOffPaise('-0.25')).toBe('-25');
    expect(roundOffPaise('+.5')).toBe('50');
    expect(roundOffPaise('-0')).toBe('0');
    expect(roundOffPaise('0.99')).toBe('99');
    for (const bad of ['1', '-1.00', '0.999', '-', 'abc', '.'])
      expect(() => roundOffPaise(bad)).toThrow();
    expect(signedMoney('40')).toBe('+₹0.40');
    expect(signedMoney('-40')).toBe('-₹0.40');
    expect(signedMoney('0')).toBe('₹0.00');
  });

  it('gives the same signature for the same bill with any request key', () => {
    const a = buildPurchase(form()).input;
    const b = { ...a, idempotencyKey: 'other' };
    expect(purchaseSignature(a)).toBe(purchaseSignature(b));
    expect(
      purchaseSignature(buildPurchase(form({ notes: 'changed' })).input),
    ).not.toBe(purchaseSignature(a));
  });

  it('keeps typed text in the draft and restores it exactly', () => {
    const typed = form({ roundOff: '-0.3', discount: '12.5' });
    const draft = draftInput({
      ...typed,
      lines: [...typed.lines, { ...typed.lines[0], rate: 'oops' }],
    });
    expect(draft.idempotencyKey).toBe('key-1');
    expect(draft.lines.at(-1)?.ratePaise).toBe('0');
    const restored = formFromDraft(draftInput(typed));
    expect(restored).toEqual(typed);
    // A draft without screen state still opens.
    const plain = formFromDraft({
      ...draftInput(typed),
      editorState: undefined,
    });
    expect(plain.lines.map((line) => line.rate)).toEqual(['1.37', '48.75']);
    expect(plain.billDate).toBe('16/12/2026');
  });

  it('compares with the last buy rate per unit and warns over 25% only', () => {
    expect(lastBuyHint(undefined, 100n)).toBeNull();
    expect(lastBuyHint(rates('100'), null)).toEqual({
      last: 'Last buy ₹1.00 /unit · 01/12/2026',
      change: null,
      warning: null,
    });
    expect(lastBuyHint(rates('100'), 125n)).toMatchObject({
      change: '+25.0%',
      warning: null,
    });
    expect(lastBuyHint(rates('100'), 126n)?.warning).toBe(
      'Rate jump: 26.0% higher than last buy — check before saving',
    );
    expect(lastBuyHint(rates('100'), 74n)).toMatchObject({
      change: '−26.0%',
      warning: 'Rate drop: 26.0% lower than last buy — check before saving',
    });
    // 137 → 140 = 2.19…% → 2.2%
    expect(lastBuyHint(rates('137'), 140n)?.change).toBe('+2.2%');
    expect(lastBuyHint(rates('137'), 137n)?.change).toBe('0.0%');
    // A newer free line has no rate: the last paid one still guards the typed rate.
    const paid = rates('100');
    const free = { ...paid.history[0], unitRatePaise: '0', ratePaise: '0' };
    expect(
      lastBuyHint({ ...paid, history: [free, ...paid.history] }, 1000n),
    ).toEqual(lastBuyHint(paid, 1000n));
  });
});
