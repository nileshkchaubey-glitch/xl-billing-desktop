import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from '@playwright/test';
import type {
  Invoice,
  Item,
  Party,
  PurchaseBill,
  PurchaseInput,
  SupplierDue,
  SupplierToPay,
} from '../../packages/contracts';
import {
  backendCommand,
  goToPage,
  seedMasters,
  syntheticInvoice,
} from './helpers';

// Payment-Out (#101) through the real Rust bridge: oldest-first allocation,
// To pay 0, reversal, Quick Pay with Paid now, and a Both party's separate
// balances. Synthetic data only.

const SUPPLIER = 'Demo Supplier — Synthetic';
const BOTH = 'Demo Both Trader — Synthetic';

function isoDaysAgo(days: number) {
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  const date = new Date(`${today}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

function purchase(
  supplier: Party,
  item: Item,
  key: string,
  billDate: string,
  ratePaise: string,
): PurchaseInput {
  return {
    idempotencyKey: key,
    supplierId: supplier.id,
    supplierBillNo: '',
    billDate,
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

async function party(
  request: APIRequestContext,
  name: string,
  partyType: 'SUPPLIER' | 'BOTH',
) {
  return backendCommand<Party>(request, 'create_party', {
    input: {
      name,
      city: 'Sample City',
      phone: '0000000003',
      address: '',
      partyType,
    },
  });
}

async function toPay(request: APIRequestContext, supplier: Party) {
  return (
    await backendCommand<SupplierToPay>(request, 'supplier_to_pay', {
      supplierId: supplier.id,
    })
  ).toPayPaise;
}

async function chooseSupplier(page: Page, name: string) {
  const lookup = page.getByRole('combobox', { name: 'Supplier', exact: true });
  await lookup.click();
  await lookup.fill(name.slice(0, 12));
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('region', { name: 'Open bills, oldest first' }),
  ).toBeVisible();
}

const allocated = (page: Page) =>
  page.getByRole('status', { name: 'Allocation status' });

test.beforeEach(async ({ page, request }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  expect((await request.post('/__test/reset')).ok()).toBe(true);
});

test('Payment-Out allocates oldest first, clears To pay and a reversal brings it back', async ({
  page,
  request,
}) => {
  const { items } = await seedMasters(request);
  const supplier = await party(request, SUPPLIER, 'SUPPLIER');
  // Newer bill saved first: the screen must still list the older one first.
  const newer = await backendCommand<PurchaseBill>(request, 'create_purchase', {
    input: purchase(supplier, items[0], 'e2e-newer', isoDaysAgo(2), '300'),
  });
  const older = await backendCommand<PurchaseBill>(request, 'create_purchase', {
    input: purchase(supplier, items[1], 'e2e-older', isoDaysAgo(9), '200'),
  });
  expect(older.totalPaise).toBe('2000');
  expect(newer.totalPaise).toBe('3000');
  expect(await toPay(request, supplier)).toBe('5000');

  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'New Sale', exact: true }),
  ).toBeVisible();
  await goToPage(page, 'Payment-Out');
  await expect(page.locator('.app-shell')).toHaveAttribute(
    'data-screen',
    'payments-out',
  );
  await expect(
    page.locator('.payment-out-workspace .work-chip').first(),
  ).toHaveText('Payment-Out');
  await chooseSupplier(page, SUPPLIER);
  await expect(page.locator('.payment-out-to-pay')).toHaveText('To pay ₹50.00');
  const bills = page
    .getByRole('region', { name: 'Open bills, oldest first' })
    .locator('tbody tr');
  await expect(bills).toHaveCount(2);
  await expect(bills.nth(0)).toContainText(older.purchaseNumber);
  await expect(bills.nth(1)).toContainText(newer.purchaseNumber);

  const save = page.getByRole('button', { name: /Save Payment-Out/ });
  const amount = page.getByRole('textbox', { name: 'Amount (₹)', exact: true });
  const payOlder = page.getByRole('textbox', {
    name: `Pay now for ${older.purchaseNumber}`,
  });
  const payNewer = page.getByRole('textbox', {
    name: `Pay now for ${newer.purchaseNumber}`,
  });
  // ₹21: Alt+A fills the older bill (₹20) first, then ₹1 of the newer one.
  await amount.fill('21');
  await expect(payOlder).toHaveValue('');
  await expect(save).toBeDisabled();
  await page.keyboard.press('Alt+a');
  await expect(payOlder).toHaveValue('20.00');
  await expect(payNewer).toHaveValue('1.00');
  await expect(allocated(page)).toHaveText('Allocated ₹21.00 of ₹21.00 ✓');
  // The whole To pay: both bills in full.
  await amount.fill('50');
  await expect(allocated(page)).toContainText('₹29.00 left');
  await expect(save).toBeDisabled();
  await page.keyboard.press('Alt+a');
  await expect(payOlder).toHaveValue('20.00');
  await expect(payNewer).toHaveValue('30.00');
  await expect(save).toBeEnabled();
  await page.keyboard.press('F8');
  await expect(
    page.getByText(`Payment-Out saved: ₹50.00 to ${SUPPLIER}.`),
  ).toBeVisible();
  await expect(page.locator('.payment-out-to-pay')).toHaveText('To pay ₹0.00');
  await expect(
    page.getByText('Nothing to pay for this supplier.', { exact: true }),
  ).toBeVisible();
  expect(await toPay(request, supplier)).toBe('0');

  // Register: one active payment over both bills; reverse it with a reason.
  const records = page.getByRole('region', { name: 'Payment-Out records' });
  await expect(records.locator('tbody tr')).toHaveCount(1);
  await expect(records).toContainText(`${older.purchaseNumber}: ₹20.00`);
  await expect(records).toContainText(`${newer.purchaseNumber}: ₹30.00`);
  await records.getByRole('button', { name: /^Reverse Payment-Out/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Reverse Payment-Out?' });
  const confirm = dialog.getByRole('button', {
    name: 'Reverse Payment-Out',
    exact: true,
  });
  await expect(confirm).toBeDisabled();
  await dialog
    .getByRole('textbox', { name: 'Reason for reversal' })
    .fill('Synthetic reversal check');
  await confirm.click();
  await expect(
    page.getByText(
      'Payment-Out reversed and moved to the Recycle Bin. Its bills are due again.',
    ),
  ).toBeVisible();
  await expect(records).toContainText('Reversed');
  await expect(page.locator('.payment-out-to-pay')).toHaveText('To pay ₹50.00');
  await expect(bills).toHaveCount(2);
  expect(await toPay(request, supplier)).toBe('5000');
  const open = await backendCommand<SupplierDue[]>(
    request,
    'supplier_open_bills',
    { supplierId: supplier.id },
  );
  expect(open.map((row) => row.duePaise)).toEqual(['2000', '3000']);
});

test('New Purchase Paid now and Quick Pay settle the bill', async ({
  page,
  request,
}) => {
  const { items } = await seedMasters(request);
  const supplier = await party(request, SUPPLIER, 'SUPPLIER');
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
  await expect(page.locator('.purchase-supplier-to-pay')).toContainText(
    'To pay ₹0.00',
  );
  await page.getByRole('combobox', { name: 'Item 1', exact: true }).click();
  await page.keyboard.type(items[0].name);
  await page.keyboard.press('Enter');
  const qty = page.getByRole('textbox', { name: 'Qty 1', exact: true });
  await qty.fill('10');
  await page.getByRole('textbox', { name: 'Rate 1', exact: true }).fill('5');
  await expect(page.getByTestId('purchase-total')).toHaveText('₹50.00');
  // Enter order after Round-off: Paid now → Method → Reference.
  await page.getByRole('textbox', { name: 'Round-off (₹)' }).focus();
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('textbox', { name: 'Paid now (₹)' }),
  ).toBeFocused();
  await page.keyboard.type('20');
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('combobox', { name: 'Paid now method' }),
  ).toBeFocused();
  await page
    .getByRole('combobox', { name: 'Paid now method' })
    .selectOption('UPI');
  await page.keyboard.press('Enter');
  await page.keyboard.type('UPI-SYN-1');
  await expect(page.getByTestId('purchase-balance')).toHaveText('₹30.00');
  await page.keyboard.press('F8');
  await expect(
    page.getByRole('heading', { name: 'Purchase saved', exact: true }),
  ).toBeVisible();
  await expect(page.getByTestId('purchase-saved-to-pay')).toHaveText('₹30.00');
  expect(await toPay(request, supplier)).toBe('3000');

  await page.getByRole('button', { name: 'Quick Pay this bill' }).click();
  await expect(page.locator('.app-shell')).toHaveAttribute(
    'data-screen',
    'payments-out',
  );
  await expect(
    page.getByText(/^Quick Pay: PUR\/.* · To pay ₹30.00$/),
  ).toBeVisible();
  await expect(
    page.getByRole('textbox', { name: 'Amount (₹)', exact: true }),
  ).toHaveValue('30.00');
  await expect(allocated(page)).toHaveText('Allocated ₹30.00 of ₹30.00 ✓');
  await page.keyboard.press('Control+s');
  await expect(
    page.getByText(`Payment-Out saved: ₹30.00 to ${SUPPLIER}.`),
  ).toBeVisible();
  expect(await toPay(request, supplier)).toBe('0');
  // The Paid now payment and the Quick Pay payment are both listed.
  const records = page.getByRole('region', { name: 'Payment-Out records' });
  await expect(records.locator('tbody tr')).toHaveCount(2);
  await expect(records).toContainText('Paid now on PUR/');
});

test('A Both party shows To receive and To pay separately on Parties', async ({
  page,
  request,
}) => {
  const { items } = await seedMasters(request);
  const both = await party(request, BOTH, 'BOTH');
  // To receive ₹105.00 (25 × ₹4.20) and To pay ₹40.00: never netted.
  await backendCommand<Invoice>(request, 'create_invoice', {
    input: syntheticInvoice(both, items[0], 'e2e-both-sale'),
  });
  await backendCommand<PurchaseBill>(request, 'create_purchase', {
    input: purchase(both, items[1], 'e2e-both-buy', isoDaysAgo(1), '400'),
  });

  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'New Sale', exact: true }),
  ).toBeVisible();
  await goToPage(page, 'Parties');
  await page
    .getByRole('button', { name: `Select Party ${BOTH}`, exact: true })
    .click();
  const row = page.locator('.party-list-table tbody tr', { hasText: BOTH });
  await expect(row.locator('.party-due-amount')).toHaveText('₹105.00');
  await expect(row.locator('.party-to-pay-amount')).toHaveText('₹40.00');
  const detail = page.getByRole('region', { name: 'Selected Party' });
  await expect(
    detail.locator('.party-due-card', { hasText: 'To receive' }),
  ).toContainText('₹105.00');
  await expect(detail.locator('.party-to-pay-card')).toContainText('₹40.00');
  await expect(detail).not.toContainText('₹65.00');
  const statement = detail.getByRole('region', { name: 'Supplier statement' });
  await expect(statement).toContainText('Purchase');
  await expect(statement.locator('tfoot')).toContainText('₹40.00');

  // Opening To pay from the party: audited, adds to To pay.
  const form = detail.getByRole('form', { name: 'Set opening To pay' });
  await form.getByRole('textbox', { name: 'Opening To pay (₹)' }).fill('10');
  // Leaving with typed work asks first; Esc keeps it.
  await goToPage(page, 'Items');
  await expect(
    page.getByRole('dialog', { name: 'Discard changes?' }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  // Focus goes back to the pressed link a moment later. Wait for it, or it
  // can take F8 away from the field.
  await expect(
    page
      .getByRole('navigation', { name: 'Main navigation', exact: true })
      .getByRole('button', { name: 'Items', exact: true }),
  ).toBeFocused();
  await form.getByRole('textbox', { name: 'Opening To pay (₹)' }).press('F8');
  await expect(
    page.getByText(`Opening To pay saved · ₹10.00 · ${BOTH}`),
  ).toBeVisible();
  await expect(form).toHaveCount(0);
  await expect(statement.locator('tfoot')).toContainText('₹50.00');
  await expect(row.locator('.party-to-pay-amount')).toHaveText('₹50.00');
  await expect(row.locator('.party-due-amount')).toHaveText('₹105.00');
});
