import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type {
  BillingApi,
  PurchaseInput,
} from '../../../../../packages/contracts';
import App from '../../app/App';
import { openPage } from '../../app/testNavigation';
import { item } from '../invoice-entry/InvoiceEditor.fixtures';
import {
  bothParty,
  customer,
  purchaseApi,
  savedBill,
  supplier,
} from './purchaseEntry.fixtures';

type User = ReturnType<typeof userEvent.setup>;

async function openPurchase(api: BillingApi) {
  const user = userEvent.setup();
  render(<App api={api} />);
  await screen.findByRole('heading', { name: 'New Sale' });
  await openPage(user, 'New Purchase');
  await screen.findByRole('heading', { name: 'New Purchase' });
  await waitFor(() =>
    expect(screen.getByRole('combobox', { name: 'Supplier' })).toHaveFocus(),
  );
  return user;
}

async function chooseSupplier(user: User, name = supplier.name) {
  const lookup = screen.getByRole('combobox', { name: 'Supplier' });
  await user.click(lookup);
  await user.type(lookup, name);
  await user.keyboard('{Enter}');
}

async function fillLine(
  user: User,
  row: number,
  values: { item?: string; packs?: string; qty?: string; rate?: string },
) {
  if (values.item) {
    await user.click(screen.getByRole('combobox', { name: `Item ${row}` }));
    await user.keyboard(values.item);
    await user.keyboard('{Enter}');
  }
  if (values.packs !== undefined) {
    const packs = screen.getByRole('textbox', { name: `Packs ${row}` });
    await user.clear(packs);
    if (values.packs) await user.type(packs, values.packs);
  }
  if (values.qty !== undefined) {
    const qty = screen.getByRole('textbox', { name: `Qty ${row}` });
    await user.clear(qty);
    await user.type(qty, values.qty);
  }
  if (values.rate !== undefined) {
    const rate = screen.getByRole('textbox', { name: `Rate ${row}` });
    await user.clear(rate);
    await user.type(rate, values.rate);
  }
}

const lastPreview = (api: BillingApi) =>
  vi.mocked(api.previewPurchase).mock.calls.at(-1)?.[0] as PurchaseInput;

describe('New Purchase', () => {
  it('goes to Discount with F4 and from the dates to the first Item with Enter', async () => {
    const user = await openPurchase(purchaseApi());
    await user.keyboard('{F4}');
    const discount = screen.getByRole('textbox', { name: 'Discount' });
    expect(discount).toHaveFocus();
    // The old text is selected, so typing replaces it.
    await user.keyboard('5');
    expect(discount).toHaveValue('5');
    await user.click(screen.getByRole('textbox', { name: /^Bill date/ }));
    await user.keyboard('{Enter}');
    expect(screen.getByRole('textbox', { name: /^Due date/ })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('combobox', { name: 'Item 1' })).toHaveFocus();
  });
  it('warns about a future bill date, not about a future due date, and still saves', async () => {
    const api = purchaseApi();
    const user = await openPurchase(api);
    await chooseSupplier(user);
    await fillLine(user, 1, { item: item.name, qty: '2', rate: '5' });
    const warning = 'This date is in the future. Check it.';
    await user.type(
      screen.getByRole('textbox', { name: 'Due date (optional)' }),
      '31/12/2099',
    );
    expect(screen.queryByText(warning)).not.toBeInTheDocument();
    const date = screen.getByRole('textbox', { name: 'Bill date' });
    await user.clear(date);
    await user.type(date, '01/12/2099');
    expect(date).toHaveAccessibleDescription(warning);
    expect(screen.getByText(`Bill date: ${warning}`)).toBeVisible();
    await user.keyboard('{F8}');
    await waitFor(() =>
      expect(api.createPurchase).toHaveBeenCalledWith(
        expect.objectContaining({ billDate: '2099-12-01' }),
      ),
    );
  });

  it('offers only Supplier and Both parties and quick-creates a Supplier with Alt+N', async () => {
    const api = purchaseApi({
      createParty: vi.fn().mockImplementation(async (input) => ({
        ...input,
        id: 'new-sup',
        outstandingPaise: '0',
      })),
    });
    const user = await openPurchase(api);
    const lookup = screen.getByRole('combobox', { name: 'Supplier' });
    await user.click(lookup);
    const choices = within(
      screen.getByRole('listbox', { name: 'Supplier choices' }),
    )
      .getAllByRole('option')
      .map((option) => option.textContent);
    expect(choices.some((text) => text?.startsWith(supplier.name))).toBe(true);
    expect(choices.some((text) => text?.startsWith(bothParty.name))).toBe(true);
    expect(choices.some((text) => text?.startsWith(customer.name))).toBe(false);
    expect(choices.some((text) => text?.startsWith('Synthetic Party'))).toBe(
      false,
    );

    await user.type(lookup, 'Fresh Supplier');
    await user.keyboard('{Alt>}n{/Alt}');
    const dialog = await screen.findByRole('dialog', { name: 'Add Party' });
    expect(
      within(dialog).getByRole('combobox', { name: 'Party type' }),
    ).toHaveValue('SUPPLIER');
    expect(
      within(dialog)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Supplier', 'Both']);
    await user.click(
      within(dialog).getByRole('button', { name: 'Create Party' }),
    );
    await waitFor(() =>
      expect(api.createParty).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Fresh Supplier',
          partyType: 'SUPPLIER',
        }),
      ),
    );
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: 'Supplier' })).toHaveValue(
        'Fresh Supplier',
      ),
    );
  });

  it('shows Rust preview amounts, stock now and the number given on save', async () => {
    const api = purchaseApi();
    const user = await openPurchase(api);
    expect(
      await screen.findByText('PUR/2026-27/000001 given on save'),
    ).toBeVisible();
    await chooseSupplier(user);
    // Enter after Supplier goes to Supplier bill no., then to Item 1.
    expect(
      screen.getByRole('textbox', { name: 'Supplier bill no. (optional)' }),
    ).toHaveFocus();
    await user.keyboard('SB-12{Enter}');
    expect(screen.getByRole('combobox', { name: 'Item 1' })).toHaveFocus();
    await user.keyboard(item.name);
    await user.keyboard('{Enter}');
    expect(screen.getByRole('textbox', { name: 'Packs 1' })).toHaveFocus();
    // Enter walks Packs → Qty → Rate.
    await user.keyboard('10{Enter}');
    expect(screen.getByRole('textbox', { name: 'Qty 1' })).toHaveFocus();
    await user.keyboard('{Control>}a{/Control}50{Enter}');
    expect(screen.getByRole('textbox', { name: 'Rate 1' })).toHaveFocus();
    await user.keyboard('{Control>}a{/Control}1.37');

    await waitFor(() =>
      expect(screen.getByLabelText('Amount 1')).toHaveTextContent('₹685.00'),
    );
    expect(screen.getByLabelText('Final Qty 1')).toHaveTextContent('500 pcs');
    expect(screen.getByLabelText('Stock now 1')).toHaveTextContent('−4 pcs');
    expect(screen.getByTestId('purchase-subtotal')).toHaveTextContent(
      '₹685.00',
    );
    expect(screen.getByTestId('purchase-total')).toHaveTextContent('₹685.00');
    expect(lastPreview(api)).toMatchObject({
      supplierId: supplier.id,
      supplierBillNo: 'SB-12',
      lines: [
        {
          itemId: item.id,
          packs: '10',
          qty: '50',
          rateKind: 'UNIT',
          ratePaise: '137',
        },
      ],
      roundOffPaise: null,
    });
    expect(
      screen.getByText('Discount and freight stay separate from item cost.'),
    ).toBeVisible();

    // Enter on Rate adds the next row.
    await user.keyboard('{Enter}');
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: 'Item 2' })).toHaveFocus(),
    );

    // Discount %, other charges and a typed round-off go to Rust as typed.
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Discount type' }),
      'PERCENT',
    );
    const discount = screen.getByRole('textbox', { name: 'Discount' });
    await user.clear(discount);
    await user.type(discount, '2');
    await user.type(
      screen.getByRole('textbox', { name: 'Other charges label' }),
      'Freight',
    );
    const charges = screen.getByRole('textbox', { name: 'Other charges (₹)' });
    await user.clear(charges);
    await user.type(charges, '150');
    await user.type(
      screen.getByRole('textbox', { name: 'Round-off (₹)' }),
      '-0.30',
    );
    await waitFor(() =>
      expect(lastPreview(api)).toMatchObject({
        discount: { kind: 'PERCENT', value: '2' },
        otherChargesLabel: 'Freight',
        otherChargesPaise: '15000',
        roundOffPaise: '-30',
      }),
    );
    // 68,500 − 1,370 + 15,000 − 30 = 82,100 paise.
    await waitFor(() =>
      expect(screen.getByTestId('purchase-total')).toHaveTextContent('₹821.00'),
    );
  });

  it('sends a per-pack rate when the line uses per pack', async () => {
    const api = purchaseApi();
    const user = await openPurchase(api);
    await chooseSupplier(user);
    await fillLine(user, 1, {
      item: item.name,
      packs: '10',
      qty: '50',
      rate: '68.50',
    });
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Rate kind 1' }),
      'PACK',
    );
    await waitFor(() =>
      expect(lastPreview(api).lines[0]).toMatchObject({
        rateKind: 'PACK',
        ratePaise: '6850',
      }),
    );
    await waitFor(() =>
      expect(screen.getByLabelText('Amount 1')).toHaveTextContent('₹685.00'),
    );

    // Rust's own message is shown when a pack rate has no Packs.
    await fillLine(user, 1, { packs: '' });
    expect(
      await screen.findByText(/a pack rate needs Packs/),
    ).toBeInTheDocument();
  });

  it('shows the last buy rate, % change and a warning over 25% without blocking save', async () => {
    const api = purchaseApi();
    const user = await openPurchase(api);
    await chooseSupplier(user);
    await fillLine(user, 1, { item: item.name, qty: '5', rate: '1.05' });
    expect(
      await screen.findByText('Last buy ₹1.00 /unit · 01/11/2026'),
    ).toBeVisible();
    expect(screen.getByText('+5.0%')).toBeVisible();
    expect(screen.queryByRole('note')).toBeNull();

    await fillLine(user, 1, { rate: '1.30' });
    expect(screen.getByText('+30.0%')).toBeVisible();
    expect(screen.getByRole('note')).toHaveTextContent(
      'Rate jump: 30.0% higher than last buy — check before saving',
    );
    // The Item box keeps a word about it when the row is not in use.
    expect(screen.getByText('Check rate')).toHaveClass('line-stock-mark');
    await fillLine(user, 1, { rate: '0.70' });
    expect(screen.getByRole('note')).toHaveTextContent(
      'Rate drop: 30.0% lower than last buy',
    );
    await user.keyboard('{F8}');
    await waitFor(() => expect(api.createPurchase).toHaveBeenCalledTimes(1));
  });

  it('opens the last 5 rates with Alt+Down, uses one, and Escape closes the list first', async () => {
    const api = purchaseApi();
    const user = await openPurchase(api);
    await chooseSupplier(user);
    await fillLine(user, 1, { item: item.name, packs: '2', qty: '25' });
    const rate = screen.getByRole('textbox', { name: 'Rate 1' });
    await user.click(rate);
    await user.keyboard('{Alt>}{ArrowDown}{/Alt}');
    const popup = await screen.findByRole('dialog', {
      name: 'Last buy rates · row 1',
    });
    expect(within(popup).getAllByRole('row')).toHaveLength(6);
    await waitFor(() => expect(popup).toHaveFocus());
    await user.keyboard('{Escape}');
    expect(
      screen.queryByRole('dialog', { name: 'Last buy rates · row 1' }),
    ).toBeNull();
    expect(rate).toHaveFocus();
    // The first Escape only closed the list: still on New Purchase.
    expect(screen.getByRole('heading', { name: 'New Purchase' })).toBeVisible();

    await user.keyboard('{Alt>}{ArrowDown}{/Alt}');
    await user.click(
      await screen.findByRole('button', {
        name: 'Use ₹50.00 per pack from PUR/2026-27/000002',
      }),
    );
    expect(rate).toHaveValue('50.00');
    expect(rate).toHaveFocus();
    expect(screen.getByRole('combobox', { name: 'Rate kind 1' })).toHaveValue(
      'PACK',
    );
  });

  it('saves with F8 and shows the saved bill; Ctrl+S saves too', async () => {
    const api = purchaseApi();
    const user = await openPurchase(api);
    await chooseSupplier(user);
    await fillLine(user, 1, { item: item.name, qty: '5', rate: '2' });
    await user.keyboard('{F8}');
    expect(
      await screen.findByRole('heading', { name: 'Purchase saved' }),
    ).toBeVisible();
    expect(screen.getByText('PUR/2026-27/000001')).toBeVisible();
    expect(api.createPurchase).toHaveBeenCalledTimes(1);
    expect(vi.mocked(api.createPurchase).mock.calls[0][0]).toMatchObject({
      supplierId: supplier.id,
      lines: [{ itemId: item.id, qty: '5', ratePaise: '200' }],
    });

    await user.click(
      screen.getByRole('button', { name: 'Start next purchase' }),
    );
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: 'Supplier' })).toHaveFocus(),
    );
    await chooseSupplier(user);
    await fillLine(user, 1, { item: item.name, qty: '3', rate: '2' });
    await user.keyboard('{Control>}s{/Control}');
    expect(
      await screen.findByRole('heading', { name: 'Purchase saved' }),
    ).toBeVisible();
    expect(api.createPurchase).toHaveBeenCalledTimes(2);
    // Two bills, two request keys.
    const [first, second] = vi
      .mocked(api.createPurchase)
      .mock.calls.map(([input]) => input.idempotencyKey);
    expect(first).not.toBe(second);
  });

  it('F9 and Ctrl+Shift+S save and open a fresh form at once', async () => {
    const api = purchaseApi();
    const user = await openPurchase(api);
    await chooseSupplier(user);
    await fillLine(user, 1, { item: item.name, qty: '5', rate: '2' });
    await user.keyboard('{F9}');
    expect(
      await screen.findByText(
        `Purchase PUR/2026-27/000001 saved · ₹10.00 · ${supplier.name}`,
      ),
    ).toBeVisible();
    // The line stays in the Save bar until something is typed again.
    const lastSaved = 'Last saved: PUR/2026-27/000001 · ₹10.00';
    expect(screen.getByText(lastSaved)).toBeVisible();
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: 'Supplier' })).toHaveFocus(),
    );
    expect(screen.getByRole('combobox', { name: 'Supplier' })).toHaveValue('');
    expect(screen.getByRole('combobox', { name: 'Item 1' })).toHaveValue('');

    await chooseSupplier(user);
    expect(screen.queryByText(lastSaved)).toBeNull();
    await fillLine(user, 1, { item: item.name, qty: '1', rate: '2' });
    await user.keyboard('{Control>}{Shift>}s{/Shift}{/Control}');
    expect(
      await screen.findByText(
        `Purchase PUR/2026-27/000002 saved · ₹2.00 · ${supplier.name}`,
      ),
    ).toBeVisible();
    expect(api.createPurchase).toHaveBeenCalledTimes(2);
  });

  it('reuses the request key on a retry and takes a new one after a change; Rust errors show as they are', async () => {
    const duplicate =
      'Supplier bill no. SB-1 is already saved for Synthetic Supplier in FY 2026-27 (PUR/2026-27/000004). Check the bill, or leave the bill no. blank.';
    const create = vi
      .fn()
      .mockRejectedValueOnce(new Error('Database is locked. Retry.'))
      .mockRejectedValueOnce(new Error(duplicate))
      .mockImplementation(async (input: PurchaseInput) => savedBill(input));
    const api = purchaseApi({ createPurchase: create });
    const user = await openPurchase(api);
    await chooseSupplier(user);
    await user.keyboard('SB-1');
    await fillLine(user, 1, { item: item.name, qty: '5', rate: '2' });

    await user.keyboard('{F8}');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Database is locked. Retry.',
    );
    // Same bill again: same key, and the form is kept.
    await user.keyboard('{F8}');
    expect(await screen.findByRole('alert')).toHaveTextContent(duplicate);
    expect(create.mock.calls[1][0].idempotencyKey).toBe(
      create.mock.calls[0][0].idempotencyKey,
    );
    expect(screen.getByRole('textbox', { name: 'Qty 1' })).toHaveValue('5');

    // After a change the next save gets a new key.
    const billNo = screen.getByRole('textbox', {
      name: 'Supplier bill no. (optional)',
    });
    await user.clear(billNo);
    await user.type(billNo, 'SB-2');
    await user.keyboard('{F8}');
    expect(
      await screen.findByRole('heading', { name: 'Purchase saved' }),
    ).toBeVisible();
    expect(create.mock.calls[2][0]).toMatchObject({ supplierBillNo: 'SB-2' });
    expect(create.mock.calls[2][0].idempotencyKey).not.toBe(
      create.mock.calls[0][0].idempotencyKey,
    );
  });

  it('blocks Save with a clear message until a Supplier and an Item are chosen', async () => {
    const api = purchaseApi();
    const user = await openPurchase(api);
    await user.keyboard('{F8}');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Not saved. Check the fields in red.',
    );
    const lookup = screen.getByRole('combobox', { name: 'Supplier' });
    const itemBox = screen.getByRole('combobox', { name: 'Item 1' });
    expect(lookup).toHaveFocus();
    expect(lookup).toHaveAccessibleDescription(/Choose a Supplier\./);
    expect(itemBox).toHaveAccessibleDescription(/Add at least one Item\./);
    await chooseSupplier(user);
    expect(lookup).not.toHaveAttribute('aria-invalid', 'true');
    await user.keyboard('{F8}');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Not saved. Add at least one Item.',
    );
    expect(itemBox).toHaveFocus();
    expect(api.createPurchase).not.toHaveBeenCalled();
  });

  it('Esc goes back to Purchases, asking first when the purchase is not saved; F2 focuses Supplier; ? opens the keys', async () => {
    const api = purchaseApi();
    const user = await openPurchase(api);
    // Supplier's open list takes the first Esc; with nothing typed the
    // second goes straight back.
    await user.keyboard('{Escape}');
    expect(screen.getByRole('heading', { name: 'New Purchase' })).toBeVisible();
    await user.keyboard('{Escape}');
    expect(
      await screen.findByRole('heading', { name: 'Purchases' }),
    ).toBeVisible();

    await openPage(user, 'New Purchase');
    await screen.findByRole('heading', { name: 'New Purchase' });
    await chooseSupplier(user);
    await fillLine(user, 1, { item: item.name, qty: '2' });
    // F2 returns to Supplier.
    await user.keyboard('{F2}');
    expect(screen.getByRole('combobox', { name: 'Supplier' })).toHaveFocus();
    // ? opens the keys overlay (not inside a text field).
    screen.getByRole('button', { name: /Keyboard help/ }).focus();
    await user.keyboard('?');
    const help = await screen.findByRole('dialog', { name: 'Keyboard help' });
    expect(help).toHaveTextContent('Last 5 buy rates from Rate');
    await user.keyboard('{Escape}');
    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', { name: 'Keyboard help' }),
      ).toBeNull(),
    );

    // An open lookup takes the first Escape.
    const lookup = screen.getByRole('combobox', { name: 'Item 1' });
    await user.click(lookup);
    expect(lookup).toHaveAttribute('aria-expanded', 'true');
    await user.keyboard('{Escape}');
    expect(lookup).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('dialog')).toBeNull();

    await user.keyboard('{Escape}');
    const prompt = await screen.findByRole('dialog', {
      name: 'Discard changes?',
    });
    const keep = within(prompt).getByRole('button', { name: 'Keep editing' });
    expect(keep).toHaveFocus();
    await user.click(keep);
    expect(screen.getByRole('heading', { name: 'New Purchase' })).toBeVisible();
    expect(api.clearPurchaseDraft).not.toHaveBeenCalled();

    await user.click(screen.getByRole('textbox', { name: 'Qty 1' }));
    await user.keyboard('{Escape}');
    await user.click(await screen.findByRole('button', { name: 'Discard' }));
    expect(
      await screen.findByRole('heading', { name: 'Purchases' }),
    ).toBeVisible();
    expect(api.clearPurchaseDraft).toHaveBeenCalled();
    expect(api.clearDraft).not.toHaveBeenCalled();
  });

  it('autosaves its own draft and resumes or discards it, separate from the sale draft', async () => {
    const api = purchaseApi();
    const user = await openPurchase(api);
    await chooseSupplier(user);
    await fillLine(user, 1, {
      item: item.name,
      packs: '3',
      qty: '4',
      rate: '1.5',
    });
    await waitFor(() => expect(api.savePurchaseDraft).toHaveBeenCalled());
    const draft = vi.mocked(api.savePurchaseDraft).mock.calls.at(-1)![0];
    expect(draft).toMatchObject({
      supplierId: supplier.id,
      lines: [{ itemId: item.id, packs: '3', qty: '4', ratePaise: '150' }],
    });
    expect(api.saveDraft).not.toHaveBeenCalled();
    expect(await screen.findByText('Draft saved on this device')).toBeVisible();

    // Next time: Resume brings back the typed text and the same request key.
    const resumed = purchaseApi({
      purchaseDraft: vi.fn().mockResolvedValue(draft),
    });
    cleanup();
    const second = await openResumable(resumed);
    expect(screen.getByRole('combobox', { name: 'Supplier' })).toHaveValue(
      supplier.name,
    );
    expect(screen.getByRole('textbox', { name: 'Rate 1' })).toHaveValue('1.5');
    await second.keyboard('{F8}');
    await waitFor(() =>
      expect(resumed.createPurchase).toHaveBeenCalledWith(
        expect.objectContaining({ idempotencyKey: draft.idempotencyKey }),
      ),
    );

    // Discard clears only the purchase draft and opens an empty form.
    cleanup();
    const discardApi = purchaseApi({
      purchaseDraft: vi.fn().mockResolvedValue(draft),
    });
    const third = userEvent.setup();
    render(<App api={discardApi} />);
    await screen.findByRole('heading', { name: 'New Sale' });
    await openPage(third, 'New Purchase');
    await third.click(
      await screen.findByRole('button', { name: 'Discard saved draft' }),
    );
    expect(discardApi.clearPurchaseDraft).toHaveBeenCalledTimes(1);
    expect(discardApi.clearDraft).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: 'Supplier' })).toHaveValue(
        '',
      ),
    );
  });
});

async function openResumable(api: BillingApi) {
  const user = userEvent.setup();
  render(<App api={api} />);
  await screen.findByRole('heading', { name: 'New Sale' });
  await openPage(user, 'New Purchase');
  const prompt = await screen.findByRole('dialog', {
    name: 'Resume your purchase draft?',
  });
  expect(prompt).toHaveTextContent('It has no purchase number yet.');
  await user.click(
    within(prompt).getByRole('button', { name: 'Resume draft' }),
  );
  await screen.findByRole('heading', { name: 'New Purchase' });
  return user;
}
