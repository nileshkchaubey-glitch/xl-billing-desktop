import { expect, test, type APIRequestContext } from '@playwright/test';
import type {
  Item,
  ItemStockList,
  Party,
  PurchaseBill,
  PurchaseDetail,
} from '../../packages/contracts';
import { backendCommand, goToPage, seedMasters } from './helpers';

// Purchases register and purchase page (#99) through the real Rust bridge:
// save a purchase, find it, cancel it (stock goes back), edit one with a
// reason, and move one to the Recycle Bin. Synthetic data only.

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
  // Stock starts today with 5 units of the first item at ₹1.00.
  await backendCommand(request, 'save_opening_stock', {
    input: {
      idempotencyKey: 'purchases-e2e-opening',
      startDate: todayIso(),
      lines: [{ itemId: items[0].id, qty: '5', costRatePaise: '100' }],
    },
  });
  return { items, supplier };
}

async function stockOf(request: APIRequestContext, item: Item) {
  const list = await backendCommand<ItemStockList>(request, 'item_stock');
  return list.rows.find((row) => row.itemId === item.id)?.qty;
}

async function createPurchase(
  request: APIRequestContext,
  supplier: Party,
  item: Item,
  key: string,
  qty: string,
) {
  return backendCommand<PurchaseBill>(request, 'create_purchase', {
    input: {
      idempotencyKey: key,
      supplierId: supplier.id,
      supplierBillNo: key.toUpperCase(),
      billDate: todayIso(),
      dueDate: null,
      notes: '',
      lines: [
        { itemId: item.id, packs: '', qty, rateKind: 'UNIT', ratePaise: '200' },
      ],
      discount: { kind: 'AMOUNT', value: '0' },
      otherChargesLabel: '',
      otherChargesPaise: '0',
      roundOffPaise: null,
    },
  });
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
});

test('save a purchase, find it in Purchases, cancel it and stock goes back', async ({
  page,
  request,
}) => {
  const { items } = await seed(request);
  expect(await stockOf(request, items[0])).toBe('5');

  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'New Sale', exact: true }),
  ).toBeVisible();
  await goToPage(page, 'New Purchase');
  await expect(
    page.getByRole('combobox', { name: 'Supplier', exact: true }),
  ).toBeFocused();
  await page.keyboard.type('Demo Supplier');
  await page.keyboard.press('Enter');
  await page.keyboard.type('SB-E2E-1');
  await page.keyboard.press('Enter');
  await page.keyboard.type(items[0].name);
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Control+a');
  await page.keyboard.type('10');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Control+a');
  await page.keyboard.type('2');
  await expect(page.getByTestId('purchase-total')).toHaveText('₹20.00');
  await page.keyboard.press('F8');
  await expect(
    page.getByRole('heading', { name: 'Purchase saved', exact: true }),
  ).toBeVisible();
  expect(await stockOf(request, items[0])).toBe('15');

  // Done goes to Purchases (#99).
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page.locator('.app-shell')).toHaveAttribute(
    'data-screen',
    'purchases',
  );
  const search = page.getByRole('textbox', {
    name: 'Search purchases',
    exact: true,
  });
  await search.fill('sb-e2e');
  const table = page.locator('#purchase-register-table');
  const row = table.locator('tbody tr');
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('PUR/');
  await expect(row).toContainText(SUPPLIER);
  await expect(row).toContainText('1 item');
  await expect(row).toContainText('₹20.00');
  await expect(row).toContainText('Active');
  await expect(table.locator('.register-total-row')).toContainText(
    'Total (1 active)',
  );
  await expect(table.locator('.register-total-row')).toContainText('₹20.00');

  // ↓ from search, Enter opens the bill.
  await search.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page.locator('.app-shell')).toHaveAttribute(
    'data-screen',
    'purchase-detail',
  );
  await expect(page.getByTestId('purchase-detail-total')).toHaveText('₹20.00');

  await page
    .getByRole('button', { name: 'Cancel purchase', exact: true })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Cancel this purchase?' });
  await dialog
    .getByRole('textbox', { name: 'Reason for cancellation', exact: true })
    .fill('Synthetic wrong bill');
  await dialog
    .getByRole('button', { name: 'Confirm cancellation', exact: true })
    .click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('.purchase-detail .status-label')).toHaveText(
    'Cancelled',
  );
  expect(await stockOf(request, items[0])).toBe('5');

  // Back keeps the register's search; the row now says Cancelled.
  await page
    .getByRole('button', { name: 'Back to Purchases', exact: true })
    .click();
  await expect(search).toHaveValue('sb-e2e');
  await expect(row).toContainText('Cancelled');
  await expect(table.locator('.register-total-row')).toContainText(
    'Total (0 active)',
  );
});

test('edit a purchase with a reason, then move another to the Recycle Bin', async ({
  page,
  request,
}) => {
  const { items, supplier } = await seed(request);
  const first = await createPurchase(request, supplier, items[0], 'e2e-a', '4');
  const second = await createPurchase(
    request,
    supplier,
    items[0],
    'e2e-b',
    '3',
  );
  expect(await stockOf(request, items[0])).toBe('12');

  await page.goto('/');
  await goToPage(page, 'Purchases');
  await page
    .getByRole('button', {
      name: `Open purchase ${first.purchaseNumber}`,
      exact: true,
    })
    .click();
  await page
    .getByRole('button', { name: 'Edit purchase', exact: true })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Edit Purchase', exact: true }),
  ).toBeVisible();
  const reason = page.getByRole('textbox', {
    name: 'Reason for changes',
    exact: true,
  });
  await expect(reason).toBeFocused();
  await reason.fill('Synthetic qty fix');
  const qty = page.getByRole('textbox', { name: 'Qty 1', exact: true });
  await qty.fill('6');
  await expect(page.getByTestId('purchase-total')).toHaveText('₹12.00');
  await page.keyboard.press('F8');
  await expect(page.locator('.app-shell')).toHaveAttribute(
    'data-screen',
    'purchase-detail',
  );
  await expect(page.getByText('Version 2', { exact: true })).toBeVisible();
  await expect(page.getByTestId('purchase-detail-total')).toHaveText('₹12.00');
  const detail = await backendCommand<PurchaseDetail>(request, 'get_purchase', {
    id: first.id,
  });
  expect(detail.revisions.map((entry) => entry.action)).toEqual([
    'SAVED',
    'AMENDED',
  ]);
  expect(detail.revisions[1].reason).toBe('Synthetic qty fix');
  expect(await stockOf(request, items[0])).toBe('14');

  // Move the second bill to the Recycle Bin.
  await page
    .getByRole('button', { name: 'Back to Purchases', exact: true })
    .click();
  await page
    .getByRole('button', {
      name: `Open purchase ${second.purchaseNumber}`,
      exact: true,
    })
    .click();
  await page
    .getByRole('button', { name: 'Move to Recycle Bin', exact: true })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Delete transaction?' });
  await dialog.getByRole('textbox').fill('Synthetic duplicate');
  await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('.purchase-detail .status-label')).toHaveText(
    'In bin',
  );
  expect(await stockOf(request, items[0])).toBe('11');

  await goToPage(page, 'Recycle Bin');
  const binTable = page.getByRole('region', {
    name: 'Deleted purchase bills table',
    exact: true,
  });
  const binRow = binTable.locator('tbody tr');
  await expect(binRow).toHaveCount(1);
  await expect(binRow).toContainText(second.purchaseNumber);
  await expect(binRow).toContainText('Purchase');
  await expect(binRow).toContainText('Synthetic duplicate');
  await expect(binRow).toContainText('₹6.00');
});

// #222: a paid purchase used to let the user fill in everything and refuse at save.
test('a paid purchase cannot be changed until its Payment-Out is reversed', async ({
  page,
  request,
}) => {
  const { items, supplier } = await seed(request);
  const bill = await createPurchase(request, supplier, items[0], 'e2e-p', '4');
  const paid = await backendCommand<{ id: string }>(
    request,
    'create_payment_out',
    {
      input: {
        idempotencyKey: 'purchases-e2e-paid',
        supplierId: supplier.id,
        amountPaise: '300',
        paymentDate: todayIso(),
        method: 'Cash',
        reference: '',
        notes: '',
        allocations: [
          {
            kind: 'PURCHASE',
            targetId: bill.id,
            amountPaise: '300',
            expectedDuePaise: '800',
          },
        ],
      },
    },
  );
  await page.goto('/');
  await goToPage(page, 'Purchases');
  const open = page.getByRole('button', {
    name: `Open purchase ${bill.purchaseNumber}`,
    exact: true,
  });
  await open.click();
  const buttons = ['Edit purchase', 'Cancel purchase', 'Move to Recycle Bin'];
  for (const name of buttons)
    await expect(
      page.getByRole('button', { name, exact: true }),
    ).toBeDisabled();
  const why = page.getByText(/^This purchase has a payment/);
  await expect(why).toBeVisible();

  await backendCommand(request, 'reverse_payment_out', {
    input: {
      paymentId: paid.id,
      idempotencyKey: 'purchases-e2e-reversed',
      reason: 'Synthetic mistake',
    },
  });
  await page
    .getByRole('button', { name: 'Back to Purchases', exact: true })
    .click();
  await open.click();
  await expect(why).toBeHidden();
  for (const name of buttons)
    await expect(page.getByRole('button', { name, exact: true })).toBeEnabled();
});
