import { describe, expect, it } from 'vitest';
import {
  checkPaymentOut,
  fillOldestFirst,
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
    date: '20/12/2026',
    amount: '1200',
    method: 'BANK',
    reference: ' NEFT-1 ',
    notes: '',
    allocations: {},
    ...change,
  };
}

describe('Payment-Out model', () => {
  it('fills oldest first in Rust order and stops at the amount', () => {
    // ₹1,200 = opening ₹500 + ₹700 of the older bill; the newer bill gets nothing.
    expect(fillOldestFirst(dues, 120000n)).toEqual({
      'OPENING:op1': '500.00',
      'PURCHASE:pb1': '700.00',
    });
    // More than every due: each row gets only its due (no advance).
    expect(fillOldestFirst(dues, 999999n)).toEqual({
      'OPENING:op1': '500.00',
      'PURCHASE:pb1': '1000.00',
      'PURCHASE:pb2': '800.00',
    });
    expect(fillOldestFirst(dues, 0n)).toEqual({});
  });

  it('sends each amount with the due the screen showed', () => {
    const typed = form({
      allocations: {
        'OPENING:op1': '500',
        'PURCHASE:pb1': '700',
        'PURCHASE:pb2': '0',
      },
    });
    expect(checkPaymentOut(typed, dues, true)).toEqual({
      problems: null,
      payment: {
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
      },
    });
  });

  it('gives each mistake its own field and never lets the amounts differ', () => {
    const problems = (change: Partial<PaymentOutForm>, ready = true) =>
      checkPaymentOut(form(change), ready ? dues : [], ready).problems;
    expect(
      problems({ supplierId: '', amount: '', date: '31/02/2026' }),
    ).toEqual({
      supplier: 'Choose a supplier.',
      amount: 'Amount must be more than 0.',
      date: 'Enter the date as DD/MM/YYYY.',
    });
    expect(problems({}, false)).toEqual({
      supplier: 'Unpaid bills are not loaded yet.',
    });
    expect(checkPaymentOut(form(), [], true).problems).toEqual({
      supplier: 'This supplier has no unpaid bills.',
    });
    expect(problems({ amount: '1.234' })).toEqual({
      amount: 'Use numbers only, with up to 2 decimals.',
    });
    expect(problems({ amount: '2300.01' })).toEqual({
      amount: 'Only ₹2,300.00 is due.',
    });
    expect(
      problems({
        allocations: { 'OPENING:op1': '500.01', 'PURCHASE:pb1': 'x' },
      }),
    ).toEqual({
      bills: {
        'OPENING:op1': 'Only ₹500.00 is due.',
        'PURCHASE:pb1': 'Use numbers only, with up to 2 decimals.',
      },
    });
    const left = {
      match: 'Match the full amount to bills: ₹700.00 left to match.',
    };
    expect(problems({ allocations: { 'OPENING:op1': '500' } })).toEqual(left);
    // An amount on a bill that is not on the screen does not count.
    expect(
      problems({
        allocations: { 'OPENING:op1': '500', 'PURCHASE:gone': '700' },
      }),
    ).toEqual(left);
    expect(
      problems({ amount: '100', allocations: { 'OPENING:op1': '500' } }),
    ).toEqual({ match: 'Match the full amount to bills: ₹400.00 too much.' });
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
