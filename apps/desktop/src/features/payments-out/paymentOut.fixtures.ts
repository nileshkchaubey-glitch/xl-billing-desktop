import { vi } from 'vitest';
import type {
  BillingApi,
  SupplierDue,
  SupplierPayment,
  SupplierPaymentInput,
} from '../../../../../packages/contracts';
import { makeApi } from '../invoice-entry/InvoiceEditor.fixtures';
import {
  bothParty,
  customer,
  supplier,
} from '../purchase-entry/purchaseEntry.fixtures';

// Synthetic Payment-Out data only (#101).
export { bothParty, customer, supplier };

export const openingDue: SupplierDue = {
  kind: 'OPENING',
  id: 'op1',
  reference: 'Opening To pay',
  supplierBillNo: null,
  date: '2026-11-01',
  dueDate: null,
  totalPaise: '50000',
  paidPaise: '0',
  duePaise: '50000',
};
export const olderBill: SupplierDue = {
  kind: 'PURCHASE',
  id: 'pb1',
  reference: 'PUR/2026-27/000001',
  supplierBillNo: 'S-11',
  date: '2026-11-05',
  dueDate: null,
  totalPaise: '120000',
  paidPaise: '20000',
  duePaise: '100000',
};
export const newerBill: SupplierDue = {
  kind: 'PURCHASE',
  id: 'pb2',
  reference: 'PUR/2026-27/000002',
  supplierBillNo: null,
  date: '2026-12-01',
  dueDate: '2026-12-31',
  totalPaise: '80000',
  paidPaise: '0',
  duePaise: '80000',
};
/** Rust order: oldest first, opening first on the same day. */
export const dues = [openingDue, olderBill, newerBill];

export function savedPayment(
  input: SupplierPaymentInput,
  change: Partial<SupplierPayment> = {},
): SupplierPayment {
  return {
    id: `pay-${input.idempotencyKey.slice(0, 6)}`,
    supplierId: input.supplierId,
    supplierName: supplier.name,
    paymentDate: input.paymentDate,
    amountPaise: input.amountPaise,
    method: input.method,
    reference: input.reference ?? '',
    notes: input.notes ?? '',
    source: 'PAYMENT_OUT',
    purchaseId: null,
    status: 'ACTIVE',
    idempotencyKey: input.idempotencyKey,
    createdAt: '2026-12-20T10:00:00Z',
    reversalReason: null,
    reversedAt: null,
    allocations: input.allocations.map((row) => ({
      kind: row.kind,
      targetId: row.targetId,
      reference: dues.find((due) => due.id === row.targetId)?.reference ?? '',
      date: '2026-11-05',
      amountPaise: row.amountPaise,
    })),
    ...change,
  };
}

export const listedPayment: SupplierPayment = {
  id: 'pay-old',
  supplierId: supplier.id,
  supplierName: supplier.name,
  paymentDate: '2026-12-10',
  amountPaise: '30000',
  method: 'UPI',
  reference: 'UPI-77',
  notes: '',
  source: 'PAYMENT_OUT',
  purchaseId: null,
  status: 'ACTIVE',
  idempotencyKey: 'old-key',
  createdAt: '2026-12-10T10:00:00Z',
  reversalReason: null,
  reversedAt: null,
  allocations: [
    {
      kind: 'PURCHASE',
      targetId: 'pb1',
      reference: 'PUR/2026-27/000001',
      date: '2026-11-05',
      amountPaise: '30000',
    },
  ],
};

export function paymentOutApi(overrides: Partial<BillingApi> = {}) {
  return makeApi({
    bootstrap: vi.fn().mockResolvedValue({
      business: {
        id: 'b1',
        name: 'Synthetic Business',
        address: '',
        phone: '',
      },
      parties: [supplier, bothParty, customer],
      items: [],
      invoices: [],
      draft: null,
    }),
    supplierOpenBills: vi.fn().mockResolvedValue(dues),
    supplierToPay: vi.fn().mockImplementation(async (supplierId: string) => ({
      supplierId,
      supplierName: supplier.name,
      purchasesPaise: '200000',
      openingPaise: '50000',
      paidPaise: '20000',
      toPayPaise: '230000',
    })),
    createPaymentOut: vi
      .fn()
      .mockImplementation(async (input: SupplierPaymentInput) =>
        savedPayment(input),
      ),
    listPaymentsOut: vi.fn().mockResolvedValue({
      rows: [listedPayment],
      totalRows: 1,
      activeTotalPaise: '30000',
    }),
    getPaymentOut: vi
      .fn()
      .mockResolvedValue({ payment: listedPayment, binEntry: null }),
    reversePaymentOut: vi.fn().mockResolvedValue({
      payment: { ...listedPayment, status: 'REVERSED' },
      binEntry: null,
    }),
    ...overrides,
  });
}
