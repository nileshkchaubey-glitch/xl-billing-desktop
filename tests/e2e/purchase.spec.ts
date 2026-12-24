import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import type {
  Item,
  Party,
  PurchaseBill,
  PurchaseInput,
  PurchasePage,
} from '../../packages/contracts';
import {
  assertNoSeriousAccessibilityIssues,
  backendCommand,
  goToPage,
  seedMasters,
} from './helpers';

// New Purchase (#98) through the real Rust bridge: keys, last buy rate,
// draft resume/discard, F8/F9 and Rust errors. Synthetic data only.

const SUPPLIER = 'Demo Supplier — Synthetic';

function todayIso() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

async function seed(request: APIRequestContext) {
  expect((await request.post('/__test/reset')).ok()).toBe(true);
  const { items } = await seedMasters(request);
  const supplier = await backendCommand<Party>(request, 'create_party', {
    input: {
      name: SUPPLIER,
      city: 'Sample City',
      phone: '0000000003',
      address: '',
      partyType: 'SUPPLIER',
    },
  });
  return { items, supplier };
}

function purchaseInput(
  supplier: Party,
  item: Item,
  key: string,
  ratePaise: string,
  supplierBillNo = '',
): PurchaseInput {
  return {
    idempotencyKey: key,
    supplierId: supplier.id,
    supplierBillNo,
    billDate: todayIso(),
    dueDate: null,
    notes: '',
    lines: [
      { itemId: item.id, packs: '', qty: '10', rateKind: 'UNIT', ratePaise },
    ],
    discount: { kind: 'AMOUNT', value: '0' },
    otherChargesLabel: '',
    otherChargesPaise: '0',
    roundOffPaise: null,
  };
}

async function openNewPurchase(page: Page) {
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'New Sale', exact: true }),
  ).toBeVisible();
  await goToPage(page, 'New Purchase');
  await expect(
    page.getByRole('heading', { name: 'New Purchase', exact: true }),
  ).toBeVisible();
  await expect(page.locator('.app-shell')).toHaveAttribute(
    'data-screen',
    'new-purchase',
  );
  // Focus Mode: no sidebar; Supplier has focus.
  await expect(
    page.getByRole('navigation', { name: 'Main navigation', exact: true }),
  ).toBeHidden();
  await expect(
    page.getByRole('combobox', { name: 'Supplier', exact: true }),
  ).toBeFocused();
}

async function enterLine(
  page: Page,
  itemName: string,
  qty: string,
  rate: string,
) {
  await page.keyboard.type(itemName);
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('textbox', { name: 'Packs 1', exact: true }),
  ).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('textbox', { name: 'Qty 1', exact: true }),
  ).toBeFocused();
  await page.keyboard.press('Control+a');
  await page.keyboard.type(qty);
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('textbox', { name: 'Rate 1', exact: true }),
  ).toBeFocused();
  await page.keyboard.press('Control+a');
  await page.keyboard.type(rate);
}

async function chooseSupplier(page: Page) {
  await page.keyboard.type('Demo Supplier');
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('textbox', {
      name: 'Supplier bill no. (optional)',
      exact: true,
    }),
  ).toBeFocused();
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
});

test('New Purchase keys, last buy rate, F8 and F9 through the real bridge', async ({
  page,
  request,
}) => {
  const { items, supplier } = await seed(request);
  // An earlier purchase at ₹1.00 per unit gives the last buy rate.
  await backendCommand<PurchaseBill>(request, 'create_purchase', {
    input: purchaseInput(supplier, items[0], 'e2e-earlier', '100'),
  });

  await openNewPurchase(page);
  await expect(
    page.getByText(/^PUR\/\d{4}-\d{2}\/000002 given on save$/),
  ).toBeVisible();
  await expect(page.locator('.purchase-workspace .list-chip')).toHaveText(
    'Purchase',
  );
  // Only Supplier and Both parties are offered.
  await page.keyboard.type('Demo');
  const choices = page.getByRole('listbox', {
    name: 'Supplier choices',
    exact: true,
  });
  await expect(choices.getByRole('option')).toHaveCount(1);
  await expect(choices.getByRole('option')).toContainText(SUPPLIER);
  await page.keyboard.press('Control+a');
  await chooseSupplier(page);
  await page.keyboard.type('SB-9');
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('combobox', { name: 'Item 1', exact: true }),
  ).toBeFocused();
  await enterLine(page, items[0].name, '10', '1.30');

  // Rust preview: 10 × ₹1.30 = ₹13.00; last buy ₹1.00 → 30% jump warning.
  await expect(page.getByLabel('Amount 1', { exact: true })).toHaveText(
    '₹13.00',
  );
  await expect(page.getByTestId('purchase-total')).toHaveText('₹13.00');
  await expect(page.locator('.line-buy-last').first()).toContainText(
    'Last buy ₹1.00 /unit',
  );
  await expect(page.getByRole('note')).toHaveText(
    'Rate jump: 30.0% higher than last buy — check before saving',
  );

  // Alt+Down shows the last rates; the first Escape only closes them.
  await page.keyboard.press('Alt+ArrowDown');
  const rates = page.getByRole('dialog', { name: 'Last buy rates · row 1' });
  await expect(rates).toBeVisible();
  await expect(rates.getByRole('row')).toHaveCount(2);
  await page.keyboard.press('Escape');
  await expect(rates).toHaveCount(0);
  await expect(
    page.getByRole('textbox', { name: 'Rate 1', exact: true }),
  ).toBeFocused();

  // F8 saves through Rust and shows the saved bill.
  await page.keyboard.press('F8');
  await expect(
    page.getByRole('heading', { name: 'Purchase saved', exact: true }),
  ).toBeVisible();
  await expect(page.locator('.purchase-saved-number')).toHaveText(
    /^Saved as PUR\/\d{4}-\d{2}\/000002$/,
  );
  let list = await backendCommand<PurchasePage>(request, 'list_purchases', {
    filter: { offset: 0, limit: 10 },
  });
  expect(list.totalRows).toBe(2);
  const saved = list.rows.find((row) => row.supplierBillNo === 'SB-9');
  expect(saved?.totalPaise).toBe('1300');
  expect(await backendCommand(request, 'purchase_draft')).toBeNull();

  // Next purchase, then F9: saved and a fresh form at once.
  await page
    .getByRole('button', { name: 'Start next purchase', exact: true })
    .click();
  await expect(
    page.getByRole('combobox', { name: 'Supplier', exact: true }),
  ).toBeFocused();
  await chooseSupplier(page);
  await page.keyboard.press('Enter');
  await enterLine(page, items[1].name, '4', '2');
  await expect(page.getByTestId('purchase-total')).toHaveText('₹8.00');
  await page.keyboard.press('F9');
  await expect(page.locator('.toast--saved')).toContainText(
    new RegExp(
      `Purchase PUR/\\d{4}-\\d{2}/000003 saved · ₹8.00 · ${SUPPLIER}$`,
    ),
  );
  const lastSaved = page.getByText(
    /^Last saved: PUR\/\d{4}-\d{2}\/000003 · ₹8\.00$/,
  );
  await expect(lastSaved).toBeInViewport();
  await expect(
    page.getByRole('combobox', { name: 'Supplier', exact: true }),
  ).toHaveValue('');
  list = await backendCommand<PurchasePage>(request, 'list_purchases', {
    filter: { offset: 0, limit: 10 },
  });
  expect(list.totalRows).toBe(3);

  // Focus is never hidden under the sticky Save bar (WCAG 2.2, 2.4.11).
  await chooseSupplier(page);
  await expect(lastSaved).toHaveCount(0);
  await page.keyboard.press('Enter');
  for (let row = 1; row <= 9; row++) {
    await page
      .getByRole('textbox', { name: `Rate ${row}`, exact: true })
      .focus();
    await page.keyboard.press('Enter');
    const next = page.getByRole('combobox', {
      name: `Item ${row + 1}`,
      exact: true,
    });
    await expect(next).toBeFocused();
    await expect
      .poll(() =>
        page.evaluate(() => {
          const focused = document.activeElement!.getBoundingClientRect();
          const footer = document
            .querySelector('.purchase-actions')!
            .getBoundingClientRect();
          return focused.bottom <= footer.top && focused.top >= 0;
        }),
      )
      .toBe(true);
  }

  // Esc with unsaved work asks first; Discard goes back to Purchases.
  await page.getByRole('textbox', { name: 'Qty 1', exact: true }).focus();
  await page.keyboard.press('Escape');
  const prompt = page.getByRole('dialog', { name: 'Discard changes?' });
  await expect(prompt).toBeVisible();
  await expect(
    prompt.getByRole('button', { name: 'Keep editing', exact: true }),
  ).toBeFocused();
  await prompt.getByRole('button', { name: 'Discard', exact: true }).click();
  await expect(page.locator('.app-shell')).toHaveAttribute(
    'data-screen',
    'purchases',
  );
  expect(await backendCommand(request, 'purchase_draft')).toBeNull();
});

test('purchase draft resumes after a reload and stays separate from the sale draft', async ({
  page,
  request,
}) => {
  const { items } = await seed(request);
  await openNewPurchase(page);
  await chooseSupplier(page);
  await page.keyboard.press('Enter');
  await enterLine(page, items[0].name, '7', '3.25');
  await expect(page.locator('.draft-chip')).toHaveText(
    'Draft saved on this device',
  );
  const draft = await backendCommand<PurchaseInput | null>(
    request,
    'purchase_draft',
  );
  expect(draft?.lines).toEqual([
    {
      itemId: items[0].id,
      packs: '',
      qty: '7',
      rateKind: 'UNIT',
      ratePaise: '325',
    },
  ]);
  const boot = await backendCommand<{ draft: unknown }>(request, 'bootstrap');
  expect(boot.draft).toBeNull();

  // Reload: New Sale opens without a sale-draft prompt.
  await page.reload();
  await expect(
    page.getByRole('heading', { name: 'New Sale', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('dialog', { name: 'Resume your saved draft?' }),
  ).toHaveCount(0);
  await goToPage(page, 'New Purchase');
  const prompt = page.getByRole('dialog', {
    name: 'Resume your purchase draft?',
  });
  await expect(prompt).toBeVisible();
  await prompt
    .getByRole('button', { name: 'Resume draft', exact: true })
    .click();
  await expect(
    page.getByRole('combobox', { name: 'Supplier', exact: true }),
  ).toHaveValue(SUPPLIER);
  await expect(
    page.getByRole('textbox', { name: 'Qty 1', exact: true }),
  ).toHaveValue('7');
  await expect(
    page.getByRole('textbox', { name: 'Rate 1', exact: true }),
  ).toHaveValue('3.25');
  await expect(page.getByTestId('purchase-total')).toHaveText('₹23.00');

  // Discard from the prompt clears only the purchase draft.
  await page.reload();
  await goToPage(page, 'New Purchase');
  await page
    .getByRole('dialog', { name: 'Resume your purchase draft?' })
    .getByRole('button', { name: 'Discard saved draft', exact: true })
    .click();
  await expect(
    page.getByRole('combobox', { name: 'Supplier', exact: true }),
  ).toHaveValue('');
  expect(await backendCommand(request, 'purchase_draft')).toBeNull();
});

test('a duplicate supplier bill no. shows the Rust message and keeps the bill', async ({
  page,
  request,
}) => {
  const { items, supplier } = await seed(request);
  await backendCommand<PurchaseBill>(request, 'create_purchase', {
    input: purchaseInput(supplier, items[0], 'e2e-dup', '100', 'INV 77'),
  });
  await openNewPurchase(page);
  await chooseSupplier(page);
  await page.keyboard.type('inv77');
  await page.keyboard.press('Enter');
  await enterLine(page, items[0].name, '2', '1');
  await page.keyboard.press('Control+s');
  await expect(page.getByRole('alert')).toContainText(
    'Supplier bill no. inv77 is already saved for',
  );
  await expect(
    page.getByRole('textbox', {
      name: 'Supplier bill no. (optional)',
      exact: true,
    }),
  ).toBeFocused();
  await expect(
    page.getByRole('textbox', { name: 'Qty 1', exact: true }),
  ).toHaveValue('2');
  const list = await backendCommand<PurchasePage>(request, 'list_purchases', {
    filter: { offset: 0, limit: 10 },
  });
  expect(list.totalRows).toBe(1);
});

test('New Purchase shows each mistake at its field and fits every window size', async ({
  page,
  request,
}) => {
  const { items } = await seed(request);
  await openNewPurchase(page);
  const supplierBox = page.getByRole('combobox', {
    name: 'Supplier',
    exact: true,
  });
  await page.keyboard.press('F8');
  await expect(page.getByRole('alert')).toContainText(
    'Not saved. Check the fields in red.',
  );
  await expect(supplierBox).toBeFocused();
  await expect(supplierBox).toHaveAttribute('aria-invalid', 'true');
  await expect(
    page.getByRole('combobox', { name: 'Item 1', exact: true }),
  ).toHaveAccessibleDescription(/Add at least one Item\./);
  await chooseSupplier(page);
  await page.keyboard.press('Enter');
  await enterLine(page, items[0].name, 'abc', '2');
  await page.keyboard.press('F8');
  const qty = page.getByRole('textbox', { name: 'Qty 1', exact: true });
  await expect(qty).toBeFocused();
  await expect(qty).toHaveAccessibleDescription(/Qty must be a number/);

  await mkdir('artifacts/ui-redesign/after', { recursive: true });
  for (const [width, height] of [
    [1024, 768],
    [1366, 768],
    [1920, 1080],
  ]) {
    await page.setViewportSize({ width, height });
    for (const name of ['Save purchase F8', 'Save & New F9', 'Cancel / Back'])
      await expect(
        page.getByRole('button', { name, exact: true }),
      ).toBeInViewport({ ratio: 1 });
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: `artifacts/ui-redesign/after/new-purchase-mistakes-${width}.png`,
    });
  }
  await assertNoSeriousAccessibilityIssues(page);

  await qty.fill('5');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByTestId('purchase-total')).toHaveText('₹10.00');
  await page.keyboard.press('F8');
  await expect(
    page.getByRole('heading', { name: 'Purchase saved', exact: true }),
  ).toBeVisible();
  await expect(page.locator('.toast--saved')).toContainText('₹10.00');
  await assertNoSeriousAccessibilityIssues(page);
});

test('a filled row without an Item stops the save; an empty row does not (#175)', async ({
  page,
  request,
}) => {
  const { items } = await seed(request);
  const purchases = () =>
    backendCommand<PurchasePage>(request, 'list_purchases', {
      filter: { offset: 0, limit: 10 },
    });
  await openNewPurchase(page);
  await chooseSupplier(page);
  await page.keyboard.press('Enter');
  await enterLine(page, items[0].name, '5', '2');
  await page.keyboard.press('Enter');
  const second = page.getByRole('combobox', { name: 'Item 2', exact: true });
  await expect(second).toBeFocused();
  const rate = page.getByRole('textbox', { name: 'Rate 2', exact: true });
  await rate.fill('7');
  await page.keyboard.press('F9');
  await expect(page.getByRole('alert')).toContainText(
    'Not saved. Choose an Item for this line.',
  );
  await expect(second).toBeFocused();
  await expect(second).toHaveAttribute('aria-invalid', 'true');
  await expect(rate).toHaveValue('7');
  await assertNoSeriousAccessibilityIssues(page);
  expect((await purchases()).totalRows).toBe(0);

  // Remove the row and add an empty one: the purchase saves without it.
  await page.getByRole('button', { name: 'Remove row 2', exact: true }).click();
  await page.getByRole('button', { name: '+ Add row', exact: true }).click();
  await expect(second).toBeFocused();
  await page.keyboard.press('F8');
  await expect(
    page.getByRole('heading', { name: 'Purchase saved', exact: true }),
  ).toBeVisible();
  const saved = await purchases();
  expect(saved.totalRows).toBe(1);
  expect(saved.rows[0].totalPaise).toBe('1000');
});

test('the Item list keeps the Supplier in view and the money boxes show the whole amount (#227)', async ({
  page,
  request,
}) => {
  const { items, supplier } = await seed(request);
  await backendCommand<PurchaseBill>(request, 'create_purchase', {
    input: purchaseInput(supplier, items[0], 'e2e-227', '100'),
  });
  await openNewPurchase(page);
  await chooseSupplier(page);
  await page.keyboard.press('Enter');
  const item = page.getByRole('combobox', { name: 'Item 1', exact: true });
  const totals = page.locator('.invoice-side');
  await expect(item).toBeFocused();
  await mkdir('artifacts/ui-redesign/after', { recursive: true });
  const sizes = [
    { width: 1920, height: 1080 },
    { width: 1488, height: 837 }, // 1920x1080 at 129% text size.
    { width: 1366, height: 768 },
    { width: 1059, height: 595 }, // 1366x768 at 129% text size.
    { width: 960, height: 640 }, // The smallest window.
  ];
  // Soft checks: one run names every window size that is wrong.
  for (const viewport of sizes) {
    await page.setViewportSize(viewport);
    await item.fill('Demo');
    const list = page.locator('.autocomplete-options');
    await expect(list).toBeVisible();
    await expect
      .configure({ soft: true })
      .poll(async () => {
        const box = (await item.boundingBox())!;
        const popup = (await list.boundingBox())!;
        return popup.y >= box.y + box.height;
      }, `${viewport.width}x${viewport.height}`)
      .toBe(true);
    // Only the list: the "per unit" box has options too.
    await expect
      .soft(list.getByRole('option').first())
      .toBeInViewport({ ratio: 1 });
    await page.screenshot({
      path: `artifacts/ui-redesign/after/new-purchase-item-list-${viewport.width}.png`,
    });
    await page.keyboard.press('Escape');
  }
  await item.fill(items[0].name);
  await page.keyboard.press('Enter');
  const qty = page.getByRole('textbox', { name: 'Qty 1', exact: true });
  const rate = page.getByRole('textbox', { name: 'Rate 1', exact: true });
  await qty.fill('1000');
  await rate.fill('9999');
  const discount = page.getByRole('textbox', { name: 'Discount', exact: true });
  await page.keyboard.press('F4');
  await expect(discount).toBeFocused();
  await page.keyboard.type('12345.50');
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('textbox', { name: 'Other charges (₹)', exact: true }),
  ).toBeFocused();
  await expect(discount).toHaveValue('12345.50');
  const paid = page.getByRole('textbox', { name: 'Paid now (₹)', exact: true });
  await paid.fill('1234567.50');
  for (const viewport of sizes) {
    const size = `${viewport.width}x${viewport.height}`;
    await page.setViewportSize(viewport);
    for (const box of [discount, paid]) {
      await expect.soft(box, size).toBeInViewport({ ratio: 1 });
      // The whole number fits, and nothing lies over the box.
      expect
        .soft(
          await box.evaluate((node: HTMLInputElement) => {
            const r = node.getBoundingClientRect();
            return {
              cut: node.scrollWidth > node.clientWidth,
              free: [r.left + 4, r.right - 4].every(
                (x) =>
                  document.elementFromPoint(x, r.top + r.height / 2) === node,
              ),
            };
          }),
          size,
        )
        .toEqual({ cut: false, free: true });
    }
    await expect
      .soft(page.getByTestId('purchase-balance'), size)
      .toBeInViewport({ ratio: 1 });
    // The last buy rates stay beside the totals card or above the strip.
    await rate.focus();
    await page.keyboard.press('Alt+ArrowDown');
    const rates = page.getByRole('dialog', { name: 'Last buy rates · row 1' });
    await expect(rates).toBeFocused();
    const popup = (await rates.boundingBox())!;
    const card = (await totals.boundingBox())!;
    expect
      .soft(
        popup.x + popup.width <= card.x || popup.y + popup.height <= card.y,
        size,
      )
      .toBe(true);
    await page.screenshot({
      path: `artifacts/ui-redesign/after/new-purchase-money-${viewport.width}.png`,
    });
    await page.keyboard.press('Escape');
  }
  await assertNoSeriousAccessibilityIssues(page);
});
