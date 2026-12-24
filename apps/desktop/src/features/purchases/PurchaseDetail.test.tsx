import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type {
  AmendPurchaseInput,
  BillingApi,
  CancelPurchaseInput,
  PurchaseDetail,
} from '../../../../../packages/contracts';
import App from '../../app/App';
import { openPage } from '../../app/testNavigation';
import { formFromBill } from '../purchase-entry/purchaseModel';
import {
  billOf,
  detailOf,
  purchasesApi,
  registerRows,
  summary,
} from './purchases.fixtures';

async function openBill(api: BillingApi, number = 'PUR/2026-27/000001') {
  const user = userEvent.setup();
  render(<App api={api} />);
  await screen.findByRole('heading', { name: 'New Sale' });
  await openPage(user, 'Purchases');
  await user.click(
    await screen.findByRole('button', { name: `Open purchase ${number}` }),
  );
  await screen.findByRole('heading', { name: number });
  return user;
}

/** getPurchase that returns the newest saved state of pur-1. */
function liveApi(overrides: Partial<BillingApi> = {}) {
  let current: PurchaseDetail = detailOf(registerRows[0]);
  const api = purchasesApi(registerRows, {
    getPurchase: vi
      .fn()
      .mockImplementation(async (id: string) =>
        id === 'pur-1'
          ? current
          : detailOf(registerRows.find((row) => row.id === id)!),
      ),
    ...overrides,
  });
  return {
    api,
    set(next: PurchaseDetail) {
      current = next;
    },
  };
}

describe('Purchase page', () => {
  it('shows lines per pack and per unit, totals and versions', async () => {
    await openBill(purchasesApi());
    const table = screen.getByRole('region', { name: 'Purchase lines table' });
    expect(table).toHaveTextContent('Synthetic Item');
    expect(table).toHaveTextContent('₹68.50 per pack');
    expect(table).toHaveTextContent('₹1.37 per unit');
    expect(table).toHaveTextContent('₹685.00');
    const card = screen.getByLabelText('Purchase totals');
    expect(card).toHaveTextContent('Discount (2%)−₹13.70');
    expect(card).toHaveTextContent('Freight₹150.00');
    expect(card).toHaveTextContent('Round-off-₹0.30');
    expect(screen.getByTestId('purchase-detail-total')).toHaveTextContent(
      '₹821.00',
    );
    expect(card).toHaveTextContent('To pay₹821.00');
    expect(
      screen.getByRole('heading', { name: 'Versions' }).parentElement,
    ).toHaveTextContent('Saved');
    expect(screen.getByText('Active')).toBeVisible();
  });

  it('cancels with a reason, the expected revision and one request key; Rust errors are shown', async () => {
    const cancelPurchase = vi
      .fn()
      .mockRejectedValueOnce(
        new Error('Synthetic: this purchase has a Payment-Out'),
      )
      .mockResolvedValue({ ...billOf(registerRows[0]), status: 'CANCELLED' });
    const live = liveApi({ cancelPurchase });
    const user = await openBill(live.api);
    const opener = screen.getByRole('button', { name: 'Cancel purchase' });
    await user.click(opener);
    // Ready to type the reason; Esc closes and the focus goes back.
    await waitFor(() =>
      expect(
        screen.getByRole('textbox', { name: 'Reason for cancellation' }),
      ).toHaveFocus(),
    );
    await user.keyboard('{Escape}');
    await waitFor(() => expect(opener).toHaveFocus());
    await user.click(opener);
    const dialog = await screen.findByRole('dialog', {
      name: 'Cancel this purchase?',
    });
    const confirm = within(dialog).getByRole('button', {
      name: 'Confirm cancellation',
    });
    expect(confirm).toBeDisabled();
    await user.type(
      within(dialog).getByRole('textbox', {
        name: 'Reason for cancellation',
      }),
      'Synthetic wrong supplier',
    );
    await user.click(confirm);
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Synthetic: this purchase has a Payment-Out',
    );
    live.set(
      detailOf(summary(1, { status: 'CANCELLED', revision: 2, inBin: false })),
    );
    await user.click(confirm);
    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', { name: 'Cancel this purchase?' }),
      ).toBeNull(),
    );
    const calls = cancelPurchase.mock.calls.map(
      ([input]) => input as CancelPurchaseInput,
    );
    expect(calls[0]).toEqual({
      purchaseId: 'pur-1',
      expectedRevision: 1,
      idempotencyKey: expect.any(String),
      reason: 'Synthetic wrong supplier',
    });
    // The retry of the same cancel keeps its request key.
    expect(calls[1].idempotencyKey).toBe(calls[0].idempotencyKey);
    expect(screen.getByText('Cancelled')).toBeVisible();
    expect(
      screen.getByText('Purchase cancelled · PUR/2026-27/000001'),
    ).toBeVisible();
    expect(
      screen.getByRole('button', { name: 'Edit purchase' }),
    ).toBeDisabled();
    expect(
      screen.getByRole('button', { name: 'Move to Recycle Bin' }),
    ).toBeDisabled();
  });

  it('locks Edit, Cancel and bin while a payment is on the bill and says what to do (#222)', async () => {
    const line =
      'This purchase has a payment, so it cannot be edited or cancelled. Reverse the payment in Payment-Out first.';
    const changes = ['Edit purchase', 'Cancel purchase', 'Move to Recycle Bin'];
    const partPaid = detailOf(registerRows[0]);
    partPaid.purchase = {
      ...partPaid.purchase,
      paidPaise: '100',
      toPayPaise: '82000',
    };
    const live = liveApi();
    live.set(partPaid);
    const user = await openBill(live.api);
    for (const name of changes)
      expect(screen.getByRole('button', { name })).toBeDisabled();
    expect(screen.getByText(line)).toBeVisible();
    // The rest can still be paid.
    expect(screen.getByRole('button', { name: 'Quick Pay' })).toBeEnabled();

    // Opened again after the payment is reversed: everything is on.
    live.set(detailOf(registerRows[0]));
    await user.click(screen.getByRole('button', { name: 'Back to Purchases' }));
    await user.click(
      await screen.findByRole('button', {
        name: 'Open purchase PUR/2026-27/000001',
      }),
    );
    await waitFor(() => expect(screen.queryByText(line)).toBeNull());
    for (const name of changes)
      expect(screen.getByRole('button', { name })).toBeEnabled();
  });

  it('moves to the Recycle Bin with a reason, and the Recycle Bin lists it as a Purchase', async () => {
    const movePurchaseToBin = vi.fn().mockResolvedValue({});
    const live = liveApi({ movePurchaseToBin });
    const user = await openBill(live.api);
    await user.click(
      screen.getByRole('button', { name: 'Move to Recycle Bin' }),
    );
    const dialog = await screen.findByRole('dialog', {
      name: 'Delete transaction?',
    });
    expect(dialog).toHaveTextContent('PUR/2026-27/000001');
    await user.type(
      within(dialog).getByRole('textbox', { name: /Reason for deletion/ }),
      'Synthetic duplicate bill',
    );
    live.set(detailOf(summary(1, { status: 'CANCELLED', inBin: true })));
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));
    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', { name: 'Delete transaction?' }),
      ).toBeNull(),
    );
    expect(movePurchaseToBin).toHaveBeenCalledWith({
      purchaseId: 'pur-1',
      expectedRevision: 1,
      idempotencyKey: expect.any(String),
      reason: 'Synthetic duplicate bill',
    });
    expect(screen.getByText('In bin')).toBeVisible();
    expect(
      screen.getByText(
        'Purchase moved to the Recycle Bin · PUR/2026-27/000001',
      ),
    ).toBeVisible();
    expect(screen.getByText(/In the Recycle Bin since/)).toBeVisible();

    // Recycle Bin: the binned purchase (PUR-4 in the list) shows read-only.
    await openPage(user, 'Recycle Bin');
    const section = await screen.findByRole('region', {
      name: 'Deleted purchase bills table',
    });
    const row = await within(section).findByText('PUR/2026-27/000004');
    expect(row.closest('tr')).toHaveTextContent('Purchase');
    expect(row.closest('tr')).toHaveTextContent('Synthetic wrong bill');
    expect(row.closest('tr')).toHaveTextContent('₹821.00');
    // 20:00 UTC on 10 Dec is 11 Dec in India.
    expect(row.closest('tr')).toHaveTextContent('11/12/2026');
  });

  it('edits through the purchase editor with a reason, the expected revision and a request key', async () => {
    const edited = { ...billOf(registerRows[0]), revision: 2 };
    const amendPurchase = vi
      .fn()
      .mockRejectedValueOnce(new Error('Synthetic: purchase changed, reload'))
      .mockResolvedValue(edited);
    const live = liveApi({ amendPurchase });
    const user = await openBill(live.api);
    await user.click(screen.getByRole('button', { name: 'Edit purchase' }));
    expect(
      await screen.findByRole('heading', { name: 'Edit Purchase' }),
    ).toBeVisible();
    const reason = screen.getByRole('textbox', {
      name: 'Reason for changes',
    });
    await waitFor(() => expect(reason).toHaveFocus());
    // Supplier is fixed; the line comes back as typed on the saved bill.
    const fixedSupplier = screen.getByRole('textbox', { name: 'Supplier' });
    expect(fixedSupplier).toHaveValue('Synthetic Supplier');
    expect(fixedSupplier).toHaveAttribute('readonly');
    expect(screen.getByRole('textbox', { name: 'Packs 1' })).toHaveValue('10');
    expect(screen.getByRole('textbox', { name: 'Rate 1' })).toHaveValue(
      '68.50',
    );
    expect(screen.queryByRole('button', { name: /Save & New/ })).toBeNull();

    // F2 goes to the Supplier box and never to New Sale, also after typing
    // (#231).
    await user.keyboard('{F2}');
    expect(fixedSupplier).toHaveFocus();
    await user.type(screen.getByRole('textbox', { name: 'Packs 1' }), '1');
    await user.keyboard('{F2}');
    expect(fixedSupplier).toHaveFocus();
    expect(
      screen.queryByRole('dialog', { name: 'Discard changes?' }),
    ).toBeNull();
    await user.clear(screen.getByRole('textbox', { name: 'Packs 1' }));
    await user.type(screen.getByRole('textbox', { name: 'Packs 1' }), '10');

    // No reason: nothing is sent.
    await user.keyboard('{F8}');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Not saved. Enter a reason for this change.',
    );
    expect(reason).toHaveFocus();
    expect(reason).toHaveAccessibleDescription(/Enter a reason/);
    expect(amendPurchase).not.toHaveBeenCalled();

    await user.type(reason, 'Synthetic rate fix');
    const packs = screen.getByRole('textbox', { name: 'Packs 1' });
    await user.clear(packs);
    await user.type(packs, '12');
    await user.keyboard('{F8}');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Synthetic: purchase changed, reload',
    );
    live.set({ ...detailOf(registerRows[0]), purchase: edited });
    await user.click(screen.getByRole('button', { name: /Save changes/ }));
    expect(
      await screen.findByRole('heading', { name: 'PUR/2026-27/000001' }),
    ).toBeVisible();
    const calls = amendPurchase.mock.calls.map(
      ([input]) => input as AmendPurchaseInput,
    );
    expect(calls).toHaveLength(2);
    expect(calls[0]).toMatchObject({
      purchaseId: 'pur-1',
      expectedRevision: 1,
      reason: 'Synthetic rate fix',
      input: {
        supplierId: 'sup1',
        supplierBillNo: 'SB-1',
        billDate: '2026-12-01',
        lines: [
          {
            itemId: 'i1',
            packs: '12',
            qty: '50',
            rateKind: 'PACK',
            ratePaise: '6850',
          },
        ],
        discount: { kind: 'PERCENT', value: '2' },
        otherChargesLabel: 'Freight',
        otherChargesPaise: '15000',
        roundOffPaise: null,
      },
    });
    expect(calls[0].input.idempotencyKey).toEqual(expect.any(String));
    // The retry of the same edit keeps its request key.
    expect(calls[1].input.idempotencyKey).toBe(calls[0].input.idempotencyKey);
    expect(screen.getByText('Version 2')).toBeVisible();
    // No purchase draft is written while editing.
    expect(live.api.savePurchaseDraft).not.toHaveBeenCalled();
  });

  it('does not save an edit while a filled row has no Item (#175)', async () => {
    const { api } = liveApi({
      amendPurchase: vi.fn().mockResolvedValue(billOf(registerRows[0])),
    });
    const user = await openBill(api);
    await user.click(screen.getByRole('button', { name: 'Edit purchase' }));
    await user.type(
      await screen.findByRole('textbox', { name: 'Reason for changes' }),
      'Synthetic extra row',
    );
    await user.click(screen.getByRole('button', { name: '+ Add row' }));
    const row = screen.getAllByRole('textbox', { name: /^Rate \d+$/ }).length;
    const rate = screen.getByRole('textbox', { name: `Rate ${row}` });
    await user.clear(rate);
    await user.type(rate, '9.00');
    await user.keyboard('{F8}');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Not saved. Choose an Item for this line.',
    );
    expect(screen.getByRole('combobox', { name: `Item ${row}` })).toHaveFocus();
    expect(rate).toHaveValue('9.00');
    expect(api.amendPurchase).not.toHaveBeenCalled();

    // Without the row, the edit is saved.
    await user.click(screen.getByRole('button', { name: `Remove row ${row}` }));
    await user.keyboard('{F8}');
    await waitFor(() => expect(api.amendPurchase).toHaveBeenCalledOnce());
  });

  it('Esc in Edit Purchase asks before discarding and returns to the purchase', async () => {
    const user = await openBill(liveApi().api);
    await user.click(screen.getByRole('button', { name: 'Edit purchase' }));
    const reason = await screen.findByRole('textbox', {
      name: 'Reason for changes',
    });
    await user.type(reason, 'x');
    await user.click(screen.getByRole('textbox', { name: 'Qty 1' }));
    await user.keyboard('{Escape}');
    const prompt = await screen.findByRole('dialog', {
      name: 'Discard changes?',
    });
    expect(prompt).toHaveTextContent('The saved purchase stays as it was.');
    await user.click(within(prompt).getByRole('button', { name: 'Discard' }));
    expect(
      await screen.findByRole('heading', { name: 'PUR/2026-27/000001' }),
    ).toBeVisible();
    // Esc on the purchase page goes back to the register.
    screen.getByRole('button', { name: 'Edit purchase' }).focus();
    await user.keyboard('{Escape}');
    expect(
      await screen.findByRole('heading', { name: 'Purchases' }),
    ).toBeVisible();
  });
});

describe('Edit form of a saved bill', () => {
  it('keeps round-off automatic when it is the automatic one, else shows it as typed', () => {
    const bill = billOf(registerRows[0]);
    expect(formFromBill(bill, 'k').roundOff).toBe('');
    expect(
      formFromBill({ ...bill, roundOffPaise: '70', totalPaise: '82200' }, 'k')
        .roundOff,
    ).toBe('0.70');
    expect(
      formFromBill({ ...bill, roundOffPaise: '-5', totalPaise: '82125' }, 'k')
        .roundOff,
    ).toBe('-0.05');
    const form = formFromBill(bill, 'k');
    expect(form).toMatchObject({
      key: 'k',
      supplierId: 'sup1',
      supplierBillNo: 'SB-1',
      billDate: '01/12/2026',
      discountKind: 'PERCENT',
      discount: '2',
      otherCharges: '150.00',
      lines: [
        {
          itemId: 'i1',
          packs: '10',
          qty: '50',
          rateKind: 'PACK',
          rate: '68.50',
        },
      ],
    });
  });
});
