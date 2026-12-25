import { vi } from 'vitest';
import type {
  BillingApi,
  PurchaseBill,
  PurchaseDetail,
  PurchaseFilter,
  PurchaseSummary,
} from '../../../../../packages/contracts';
import { item } from '../invoice-entry/InvoiceEditor.fixtures';
import {
  purchaseApi,
  supplier,
} from '../purchase-entry/purchaseEntry.fixtures';

// Synthetic purchase bills for component tests only.
export function summary(
  number: number,
  overrides: Partial<PurchaseSummary> = {},
): PurchaseSummary {
  return {
    id: `pur-${number}`,
    purchaseNumber: `PUR/2026-27/00000${number}`,
    billDate: `2026-12-0${number}`,
    dueDate: null,
    supplierId: supplier.id,
    supplierName: supplier.name,
    supplierBillNo: `SB-${number}`,
    status: 'ACTIVE',
    inBin: false,
    revision: 1,
    lineCount: number,
    totalPaise: `${number}0000`,
    paidPaise: '0',
    toPayPaise: `${number}0000`,
    ...overrides,
  };
}

export const registerRows: PurchaseSummary[] = [
  summary(1),
  summary(2, { supplierName: 'Synthetic Packaging Mill', supplierId: 'sup2' }),
  summary(3, { status: 'CANCELLED', revision: 2 }),
  summary(4, { status: 'CANCELLED', inBin: true, revision: 2 }),
];

export function billOf(row: PurchaseSummary): PurchaseBill {
  return {
    id: row.id,
    purchaseNumber: row.purchaseNumber,
    supplierId: row.supplierId,
    supplierName: row.supplierName,
    supplierPhone: '',
    supplierAddress: '',
    supplierBillNo: row.supplierBillNo,
    billDate: row.billDate,
    dueDate: row.dueDate,
    notes: '',
    status: row.status,
    revision: row.revision,
    lines: [
      {
        itemId: item.id,
        itemName: item.name,
        unit: 'pcs',
        brand: '',
        packing: '',
        packs: '10',
        qty: '50',
        finalQty: '500',
        rateKind: 'PACK',
        ratePaise: '6850',
        amountPaise: '68500',
        unitRatePaise: '137',
        costPaise: '82130',
      },
    ],
    subtotalPaise: '68500',
    discount: { kind: 'PERCENT', value: '2' },
    discountPaise: '1370',
    otherChargesLabel: 'Freight',
    otherChargesPaise: '15000',
    roundOffPaise: '-30',
    totalPaise: '82100',
    paidPaise: '0',
    toPayPaise: '82100',
  };
}

export function detailOf(row: PurchaseSummary): PurchaseDetail {
  const bill = billOf(row);
  return {
    purchase: bill,
    revisions: [
      {
        revision: 1,
        action: 'SAVED',
        reason: '',
        createdAt: '2026-12-01T05:00:00.000Z',
        purchase: { ...bill, revision: 1, status: 'ACTIVE' },
      },
    ],
    binEntry: row.inBin
      ? {
          id: `bin-${row.id}`,
          purchaseId: row.id,
          purchaseNumber: row.purchaseNumber,
          billDate: row.billDate,
          supplierName: row.supplierName,
          totalPaise: bill.totalPaise,
          reason: 'Synthetic wrong bill',
          deletedAt: '2026-12-10T20:00:00.000Z',
        }
      : null,
    stockPosted: true,
  };
}

/** Purchase API over a small in-memory list (synthetic data only). */
export function purchasesApi(
  rows: PurchaseSummary[] = registerRows,
  overrides: Partial<BillingApi> = {},
): BillingApi {
  const details = new Map(rows.map((row) => [row.id, detailOf(row)]));
  return purchaseApi({
    listPurchases: vi
      .fn()
      .mockImplementation(async (filter: PurchaseFilter) => {
        const matching = rows.filter(
          (row) => !filter.status || row.status === filter.status,
        );
        return {
          rows: matching.slice(filter.offset, filter.offset + filter.limit),
          totalRows: matching.length,
          activeTotalPaise: '0',
        };
      }),
    getPurchase: vi.fn().mockImplementation(async (id: string) => {
      const detail = details.get(id);
      if (!detail) throw new Error('Purchase not found');
      return detail;
    }),
    ...overrides,
  });
}
