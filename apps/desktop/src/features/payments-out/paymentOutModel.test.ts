import { describe, expect, it } from 'vitest';
import {
  allocateOldestFirst,
  allocationSummary,
  buildPaymentOut,
  keepUnchangedAllocations,
  paymentOutRows,
  sortPaymentsOut,
  type PaymentOutForm,
} from './paymentOutModel';
import {
  dues,
  listedPayment,
  newerBill,
  olderBill,
  openingDue,
} from './paymentOut.fixtures';

function form(change: Partial<PaymentOutForm> = {}): PaymentOutForm {
  return {
    supplierId: 'sup1',
    paymentDate: '2026-12-20',
    amount: '1200',
    method: 'BANK',
    reference: ' NEFT-1 ',
    notes: '',
    allocations: {},
    ...change,
  };
}

describe('Payment-Out model', () => {
  it('allocates oldest first in Rust order and stops at the amount', () => {
    // ₹1,200 = opening ₹500 + ₹700 of the older bill; the newer bill gets nothing.
    expect(allocateOldestFirst(dues, 120000n)).toEqual({
      'OPENING:op1': '500.00',
      'PURCHASE:pb1': '700.00',
    });
    // More than every due: each row gets only its due (no advance).
    expect(allocateOldestFirst(dues, 999999n)).toEqual({
      'OPENING:op1': '500.00',
      'PURCHASE:pb1': '1000.00',
      'PURCHASE:pb2': '800.00',
    });
    expect(allocateOldestFirst(dues, 0n)).toEqual({});
  });

  it('sums typed allocations exactly and says when they equal the amount', () => {
    expect(
      allocationSummary('1200', {
        'OPENING:op1': '500',
        'PURCHASE:pb1': '700.00',
      }),
    ).toEqual({ amount: 120000n, allocated: 120000n, left: 0n, equal: true });
    expect(allocationSummary('1200', { 'OPENING:op1': '500' })).toMatchObject({
      left: 70000n,
      equal: false,
    });
    expect(allocationSummary('100', { 'OPENING:op1': '500' })).toMatchObject({
      left: -40000n,
      equal: false,
    });
    // Nothing typed is never "equal".
    expect(allocationSummary('', {})).toMatchObject({ equal: false });
    expect(allocationSummary('1.234', {})).toBeNull();
  });

  it('sends each allocation with the due the screen showed', () => {
    const input = buildPaymentOut(
      form({
        allocations: {
          'OPENING:op1': '500',
          'PURCHASE:pb1': '700',
          'PURCHASE:pb2': '0',
        },
      }),
      dues,
    );
    expect(input).toEqual({
      supplierId: 'sup1',
      paymentDate: '2026-12-20',
      amountPaise: '120000',
      method: 'BANK',
      reference: 'NEFT-1',
      notes: '',
      allocations: [
        {
          kind: 'OPENING',
          targetId: 'op1',
          amountPaise: '50000',
          expectedDuePaise: '50000',
        },
        {
          kind: 'PURCHASE',
          targetId: 'pb1',
          amountPaise: '70000',
          expectedDuePaise: '100000',
        },
      ],
    });
  });

  it('refuses a sum that does not equal the amount, and unknown rows', () => {
    expect(() =>
      buildPaymentOut(form({ allocations: { 'OPENING:op1': '500' } }), dues),
    ).toThrow('Allocate exactly ₹1,200.00 before saving (allocated ₹500.00)');
    expect(() => buildPaymentOut(form(), dues)).toThrow('Allocate exactly');
    expect(() =>
      buildPaymentOut(
        form({ amount: '5', allocations: { 'PURCHASE:gone': '5' } }),
        dues,
      ),
    ).toThrow('Open bills changed');
    expect(() => buildPaymentOut(form({ supplierId: '' }), dues)).toThrow(
      'Select a Supplier',
    );
    expect(() => buildPaymentOut(form({ amount: '0' }), dues)).toThrow(
      'greater than zero',
    );
  });

  it('keeps typed amounts only for rows whose due did not change', () => {
    const typed = { 'OPENING:op1': '500', 'PURCHASE:pb1': '700' };
    const after = [openingDue, { ...olderBill, duePaise: '60000' }, newerBill];
    expect(keepUnchangedAllocations(typed, dues, after)).toEqual({
      'OPENING:op1': '500',
    });
  });

  it('sorts for display and exports the Rust total', () => {
    const later = { ...listedPayment, id: 'b', paymentDate: '2026-12-15' };
    expect(
      sortPaymentsOut([listedPayment, later], {
        field: 'DATE',
        descending: true,
      }).map((row) => row.id),
    ).toEqual(['b', 'pay-old']);
    const rows = paymentOutRows([listedPayment], '30000');
    expect(rows[1]).toEqual([
      '1',
      '10/12/2026',
      listedPayment.supplierName,
      '300.00',
      'UPI',
      'UPI-77',
      'Active',
      'PUR/2026-27/000001: 300.00',
      'Payment-Out',
    ]);
    expect(rows.at(-1)?.slice(0, 4)).toEqual([
      'Total (1 active)',
      '',
      '',
      '300.00',
    ]);
  });
});
