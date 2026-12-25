import { vi } from 'vitest';
import type {
  BillingApi,
  ItemPurchaseRates,
  PurchaseBill,
  PurchaseInput,
  PurchaseTotals,
} from '../../../../../packages/contracts';
import {
  business,
  item,
  makeApi,
  party,
} from '../invoice-entry/InvoiceEditor.fixtures';

export const supplier = {
  ...party,
  id: 'sup1',
  name: 'Synthetic Supplier',
  city: 'Test City',
  partyType: 'SUPPLIER' as const,
};
export const bothParty = {
  ...party,
  id: 'both1',
  name: 'Synthetic Trader Both',
  partyType: 'BOTH' as const,
};
export const customer = { ...party, name: 'Synthetic Customer Only' };
export const foil = {
  ...item,
  id: 'i2',
  name: 'Synthetic Foil',
  unit: 'roll',
  qtyPrecision: 0,
};

const itemsById = new Map([
  [item.id, item],
  [foil.id, foil],
]);

/**
 * Stand-in for Rust preview_purchase in component tests (whole numbers only).
 * Rust's own rules are proven in apps/desktop/src-tauri/tests/purchases.rs.
 */
export function fakeTotals(input: PurchaseInput): PurchaseTotals {
  const lines = input.lines.map((line) => {
    const source = itemsById.get(line.itemId) ?? item;
    const packs = line.packs ? BigInt(line.packs) : 1n;
    const finalQty = BigInt(line.qty) * packs;
    const rate = BigInt(line.ratePaise);
    if (line.rateKind === 'PACK' && !line.packs)
      throw new Error(
        `${source.name}: a pack rate needs Packs (blank Packs means Open Box)`,
      );
    const amount = line.rateKind === 'PACK' ? packs * rate : finalQty * rate;
    return {
      itemId: line.itemId,
      itemName: source.name,
      unit: source.unit,
      brand: '',
      packing: '',
      packs: line.packs,
      qty: line.qty,
      finalQty: finalQty.toString(),
      rateKind: line.rateKind,
      ratePaise: line.ratePaise,
      amountPaise: amount.toString(),
      unitRatePaise: (finalQty ? amount / finalQty : 0n).toString(),
      costPaise: null,
    };
  });
  const subtotal = lines.reduce(
    (sum, line) => sum + BigInt(line.amountPaise),
    0n,
  );
  const discount =
    input.discount.kind === 'AMOUNT'
      ? BigInt(input.discount.value)
      : (subtotal * BigInt(Number(input.discount.value) * 100)) / 10000n;
  const charges = BigInt(input.otherChargesPaise || '0');
  const before = subtotal - discount + charges;
  const rest = ((before % 100n) + 100n) % 100n;
  const round =
    input.roundOffPaise != null
      ? BigInt(input.roundOffPaise)
      : rest >= 50n
        ? 100n - rest
        : -rest;
  return {
    lines,
    subtotalPaise: subtotal.toString(),
    discountPaise: discount.toString(),
    otherChargesPaise: charges.toString(),
    roundOffPaise: round.toString(),
    totalPaise: (before + round).toString(),
  };
}

export function savedBill(
  input: PurchaseInput,
  number = 'PUR/2026-27/000001',
): PurchaseBill {
  const totals = fakeTotals(input);
  return {
    ...totals,
    id: `bill-${number}`,
    purchaseNumber: number,
    supplierId: input.supplierId,
    supplierName: supplier.name,
    supplierPhone: '',
    supplierAddress: '',
    supplierBillNo: input.supplierBillNo || null,
    billDate: input.billDate,
    dueDate: input.dueDate ?? null,
    notes: input.notes ?? '',
    status: 'ACTIVE',
    revision: 1,
    discount: input.discount,
    otherChargesLabel: input.otherChargesLabel ?? '',
    paidPaise: '0',
    toPayPaise: totals.totalPaise,
  };
}

export const containerRates: ItemPurchaseRates = {
  itemId: item.id,
  lastRatePaise: '100',
  history: [1, 2, 3, 4, 5, 6].map((index) => ({
    purchaseId: `old-${index}`,
    purchaseNumber: `PUR/2026-27/00000${index}`,
    billDate: `2026-11-0${index}`,
    supplierName: supplier.name,
    finalQty: '50',
    unit: 'pcs',
    rateKind: index === 2 ? ('PACK' as const) : ('UNIT' as const),
    ratePaise: index === 2 ? '5000' : String(100 + index - 1),
    unitRatePaise: index === 2 ? '100' : String(100 + index - 1),
  })),
};

export function purchaseApi(overrides: Partial<BillingApi> = {}): BillingApi {
  let serial = 0;
  return makeApi({
    bootstrap: vi.fn().mockResolvedValue({
      business,
      parties: [party, supplier, bothParty, customer],
      items: [item, foil],
      invoices: [],
      draft: null,
    }),
    previewPurchase: vi
      .fn()
      .mockImplementation(async (input) => fakeTotals(input)),
    createPurchase: vi.fn().mockImplementation(async (input) => {
      serial += 1;
      return savedBill(input, `PUR/2026-27/00000${serial}`);
    }),
    itemPurchaseRates: vi
      .fn()
      .mockImplementation(async (itemId: string) =>
        itemId === item.id
          ? containerRates
          : { itemId, lastRatePaise: null, history: [] },
      ),
    savePurchaseDraft: vi.fn().mockResolvedValue(undefined),
    clearPurchaseDraft: vi.fn().mockResolvedValue(undefined),
    itemStock: vi.fn().mockResolvedValue({
      startDate: '2026-04-01',
      rows: [
        {
          itemId: item.id,
          itemName: item.name,
          unit: 'pcs',
          qtyPrecision: 0,
          active: true,
          qty: '-4',
          valuePaise: '0',
          unitCostMillipaise: null,
          costMissing: false,
          hasOpening: true,
          hasMovements: true,
          purchaseRatePaise: '100',
          minStock: null,
        },
      ],
    }),
    ...overrides,
  });
}
