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
  assertNoSeriousAccessibilityIssues,
  backendCommand,
  goToPage,
  holdEnter,
  seedMasters,
  syntheticInvoice,
} from './helpers';

// Payment-Out (#101, #134) through the real Rust bridge: fill oldest first,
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
    page.getByRole('region', { name: 'Unpaid bills, oldest first' }),
  ).toBeVisible();
}

const total = (page: Page) =>
  page.getByRole('status', { name: 'Payment total' });
const supplierBox = (page: Page) =>
  page.getByRole('combobox', { name: 'Supplier', exact: true });

test.beforeEach(async ({ page, request }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  expect((await request.post('/__test/reset')).ok()).toBe(true);
});

test('Payment-Out fills oldest first, clears To pay and a reversal brings it back', async ({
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
    page.getByRole('heading', { name: 'Payment-Out', exact: true }),
  ).toHaveCSS('font-size', '20px');
  await chooseSupplier(page, SUPPLIER);
  await expect(supplierBox(page)).toHaveAccessibleDescription(/To pay ₹50.00$/);
  const bills = page
    .getByRole('region', { name: 'Unpaid bills, oldest first' })
    .locator('tbody tr');
  await expect(bills).toHaveCount(2);
  await expect(bills.nth(0)).toContainText(older.purchaseNumber);
  await expect(bills.nth(1)).toContainText(newer.purchaseNumber);

  const save = page.getByRole('button', { name: 'Save Payment-Out' });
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
  await expect(total(page)).toHaveText('₹21.00 left to match');
  await page.keyboard.press('Alt+a');
  await expect(payOlder).toHaveValue('20.00');
  await expect(payNewer).toHaveValue('1.00');
  await expect(total(page)).toHaveText('₹21.00 matched ✓');
  // The whole To pay: both bills in full.
  await amount.fill('50');
  await expect(total(page)).toHaveText('₹29.00 left to match');
  // The amount must match bills: this press saves nothing.
  await save.click();
  await expect(
    page.getByText('Match the full amount to bills: ₹29.00 left to match.'),
  ).toBeVisible();
  await expect(payOlder).toBeFocused();
  expect(await toPay(request, supplier)).toBe('5000');
  await assertNoSeriousAccessibilityIssues(page);
  await page.keyboard.press('Alt+a');
  await expect(payOlder).toHaveValue('20.00');
  await expect(payNewer).toHaveValue('30.00');
  // Esc asks first; Enter keeps editing.
  await page.keyboard.press('Escape');
  await expect(
    page.getByRole('dialog', { name: 'Discard changes?' }),
  ).toContainText('This Payment-Out is not saved.');
  await page.keyboard.press('Enter');
  await expect(payNewer).toHaveValue('30.00');
  // Pressing the key twice still saves one payment.
  await page.keyboard.press('F8');
  await page.keyboard.press('F8');
  await expect(
    page.getByText(`Payment-Out saved · ₹50.00 · ${SUPPLIER}`),
  ).toBeInViewport({ ratio: 1 });
  await expect(total(page)).toHaveText(`Last saved: ₹50.00 · ${SUPPLIER}`);
  await expect(amount).toHaveValue('');
  await expect(supplierBox(page)).toBeFocused();
  await expect(supplierBox(page)).toHaveAccessibleDescription(/To pay ₹0.00$/);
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
    page.getByText('Payment-Out reversed. The bills are due again.'),
  ).toBeVisible();
  await expect(records).toContainText('Reversed');
  await expect(supplierBox(page)).toHaveAccessibleDescription(/To pay ₹50.00$/);
  await expect(bills).toHaveCount(2);
  await assertNoSeriousAccessibilityIssues(page);
  expect(await toPay(request, supplier)).toBe('5000');
  const open = await backendCommand<SupplierDue[]>(
    request,
    'supplier_open_bills',
    { supplierId: supplier.id },
  );
  expect(open.map((row) => row.duePaise)).toEqual(['2000', '3000']);
  // Nothing typed: Esc goes back without a question.
  await page.keyboard.press('Escape');
  await expect(page.locator('.app-shell')).toHaveAttribute(
    'data-screen',
    'sales',
  );
});

test('Payment-Out keeps its form sizes and Save bar at 1024, 1366 and 1920', async ({
  page,
  request,
}, testInfo) => {
  const { items } = await seedMasters(request);
  const supplier = await party(request, SUPPLIER, 'SUPPLIER');
  await backendCommand<PurchaseBill>(request, 'create_purchase', {
    input: purchase(supplier, items[0], 'e2e-size', isoDaysAgo(2), '300'),
  });
  await page.goto('/');
  await goToPage(page, 'Payment-Out');
  await chooseSupplier(page, SUPPLIER);
  await page.getByRole('textbox', { name: 'Amount (₹)' }).fill('30');
  await page.getByRole('button', { name: 'Fill oldest first' }).click();
  const save = page.getByRole('button', { name: 'Save Payment-Out' });
  for (const [width, height] of [
    [1024, 768],
    [1366, 768],
    [1920, 1080],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(save).toBeInViewport({ ratio: 1 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width + 1);
    const problems = await page
      .getByRole('form', { name: 'New Payment-Out' })
      .evaluate((element) => {
        const outer = element.getBoundingClientRect();
        return [...element.querySelectorAll('input, select, button')].flatMap(
          (control) => {
            const box = control.getBoundingClientRect();
            const name =
              control.getAttribute('aria-label') ??
              control.parentElement?.innerText;
            return [
              Math.round(box.height) !== 36 && `${name}: height ${box.height}`,
              (box.left < outer.left || box.right > outer.right) &&
                `${name}: outside the form`,
              box.width < 90 && `${name}: only ${box.width}px wide`,
            ].filter(Boolean);
          },
        );
      });
    expect(problems).toEqual([]);
    await page.screenshot({
      path: testInfo.outputPath(`payment-out-${width}.png`),
      fullPage: true,
    });
  }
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

  // An Enter that stays down opens the form, but never saves it (#231).
  await page.getByRole('button', { name: 'Quick Pay this bill' }).focus();
  await holdEnter(page);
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
  await expect(
    page.getByRole('textbox', { name: 'Amount (₹)', exact: true }),
  ).toBeFocused();
  await expect(total(page)).toHaveText('₹30.00 matched ✓');
  expect(await toPay(request, supplier)).toBe('3000');
  await page.keyboard.press('Control+s');
  await expect(
    page.getByText(`Payment-Out saved · ₹30.00 · ${SUPPLIER}`),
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

test('The supplier statement shows whole amounts at 1366 and 1280 (#232)', async ({
  page,
  request,
}, testInfo) => {
  const { items } = await seedMasters(request);
  const supplier = await party(request, SUPPLIER, 'SUPPLIER');
  // 10 × ₹10,00,000 = ₹1,00,00,000 for one bill.
  const bill = await backendCommand<PurchaseBill>(request, 'create_purchase', {
    input: purchase(
      supplier,
      items[0],
      'e2e-crore',
      isoDaysAgo(1),
      '100000000',
    ),
  });
  await backendCommand(request, 'create_payment_out', {
    input: {
      idempotencyKey: 'e2e-crore-paid',
      supplierId: supplier.id,
      paymentDate: isoDaysAgo(1),
      amountPaise: '123456750',
      method: 'CASH',
      reference: 'A long reference that does not fit in a small window',
      notes: '',
      allocations: [
        {
          kind: 'PURCHASE',
          targetId: bill.id,
          amountPaise: '123456750',
          expectedDuePaise: bill.toPayPaise,
        },
      ],
    },
  });
  await page.goto('/');
  await goToPage(page, 'Parties');
  await page
    .getByRole('button', { name: `Select Party ${SUPPLIER}`, exact: true })
    .click();
  const statement = page.getByRole('region', { name: 'Supplier statement' });
  await expect(statement.locator('tfoot')).toContainText('₹87,65,432.50');
  for (const width of [1366, 1280]) {
    await page.setViewportSize({ width, height: 768 });
    // No amount is cut, and the last column ends inside the box.
    const cut = await statement.evaluate((box) => {
      const edge = box.getBoundingClientRect().right;
      return [...box.querySelectorAll('.text-right')]
        .filter(
          (cell) =>
            cell.scrollWidth > cell.clientWidth + 1 ||
            cell.getBoundingClientRect().right > edge + 1,
        )
        .map((cell) => cell.textContent);
    });
    expect(cut, `cut at ${width}`).toEqual([]);
    await statement.screenshot({
      path: testInfo.outputPath(`supplier-statement-${width}.png`),
    });
  }
  // The long reference gives the room; the mouse shows all of it.
  const reference = statement.getByRole('cell', { name: /A long reference/ });
  await reference.hover();
  await expect(reference).toHaveAttribute(
    'title',
    /A long reference that does not fit in a small window/,
  );
});

test('Reverse is whole in the list on a small screen (#235)', async ({
  page,
  request,
}, testInfo) => {
  const { items } = await seedMasters(request);
  const supplier = await party(
    request,
    'Demo Supplier with a very long name for the list — Synthetic',
    'SUPPLIER',
  );
  const bill = await backendCommand<PurchaseBill>(request, 'create_purchase', {
    input: purchase(supplier, items[0], 'e2e-wide', isoDaysAgo(1), '100000000'),
  });
  let due = BigInt(bill.toPayPaise);
  const pay = async (key: string, amountPaise: string) => {
    const payment = await backendCommand<{ id: string }>(
      request,
      'create_payment_out',
      {
        input: {
          idempotencyKey: key,
          supplierId: supplier.id,
          paymentDate: isoDaysAgo(1),
          amountPaise,
          method: 'CASH',
          reference: 'A long reference that does not fit in a small window',
          notes: '',
          allocations: [
            {
              kind: 'PURCHASE',
              targetId: bill.id,
              amountPaise,
              expectedDuePaise: String(due),
            },
          ],
        },
      },
    );
    due -= BigInt(amountPaise);
    return payment.id;
  };
  await backendCommand(request, 'reverse_payment_out', {
    input: {
      paymentId: await pay('e2e-wide-1', '3000'),
      idempotencyKey: 'e2e-wide-reversed',
      reason: 'A long reason for the reversal of this payment',
    },
  });
  due += 3000n;
  await pay('e2e-wide-2', '123456750');
  await page.goto('/');
  await goToPage(page, 'Payment-Out');
  const list = page.getByRole('region', { name: 'Payment-Out records' });
  await expect(list.locator('tbody tr')).toHaveCount(2);
  await list.scrollIntoViewIfNeeded();
  // 1350: the same screen with a scroll bar beside a long list.
  for (const width of [1350, 1366, 1920]) {
    await page.setViewportSize({ width, height: 768 });
    const found = await list.evaluate((box) => {
      const edge = box.getBoundingClientRect().right;
      return {
        sideways: box.scrollWidth - box.clientWidth,
        cut: [...box.querySelectorAll('tbody button, tbody .text-right')]
          .filter(
            (part) =>
              part.getBoundingClientRect().right > edge ||
              part.scrollWidth > part.clientWidth + 1,
          )
          .map((part) => part.textContent),
        columns: [...box.querySelectorAll('thead th')].map(
          (cell) =>
            `${cell.textContent} ${Math.round(cell.getBoundingClientRect().width)}`,
        ),
      };
    });
    expect(found, `at ${width}`).toMatchObject({ sideways: 0, cut: [] });
    await list.screenshot({
      path: testInfo.outputPath(`payment-out-list-${width}.png`),
    });
  }
  // What is cut shows in full under the mouse.
  const reason = list.getByRole('cell', { name: /A long reason/ });
  await page.setViewportSize({ width: 1366, height: 768 });
  await reason.hover();
  await expect(reason).toHaveAttribute(
    'title',
    /A long reason for the reversal of this payment/,
  );
});
