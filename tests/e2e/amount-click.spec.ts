import { expect, test, type Locator, type Page } from '@playwright/test';
import type {
  Bootstrap,
  Invoice,
  PurchasePage,
} from '../../packages/contracts';
import { backendCommand, goToPage, seedMasters } from './helpers';

// A mouse click in an amount box and then the amount: exactly that amount is
// saved (#235). Real clicks between the digits, through the real Rust bridge.

const box = (page: Page | Locator, name: string) =>
  page.getByRole('textbox', { name, exact: true });

/** Clicks between the first and the last digit of a right-aligned amount. */
async function clickDigits(field: Locator) {
  const { width, height } = (await field.boundingBox())!;
  await field.click({ position: { x: width - 24, y: height / 2 } });
}
const selection = (field: Locator) =>
  field.evaluate((element: HTMLInputElement) => [
    element.selectionStart,
    element.selectionEnd,
  ]);

test.beforeEach(async ({ page, request }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  expect((await request.post('/__test/reset')).ok()).toBe(true);
});

test('New Sale: a click and 20 saves 20, and a second click corrects one digit (#235)', async ({
  page,
  request,
}) => {
  const { party, items } = await seedMasters(request);
  await page.goto('/');
  await page
    .getByRole('combobox', { name: 'Party', exact: true })
    .fill(party.name);
  await page.keyboard.press('Enter');
  const itemBox = page.getByRole('combobox', { name: 'Item 1', exact: true });
  await itemBox.fill(items[0].name);
  await page.keyboard.press('Enter');
  // Enter from box to box: every number is typed over the old one.
  await expect(box(page, 'Packs 1')).toBeFocused();
  await page.keyboard.type('3');
  await page.keyboard.press('Enter');
  await page.keyboard.type('30');
  await page.keyboard.press('Enter');
  await page.keyboard.type('7');
  await expect(box(page, 'Qty 1')).toHaveValue('30');
  await expect(box(page, 'Rate 1')).toHaveValue('7');
  await expect(page.getByTestId('grand-total')).toHaveText('₹630.00');

  const received = box(page, 'Received now (₹)');
  await expect(received).toHaveValue('0.00');
  await clickDigits(received);
  expect(await selection(received)).toEqual([0, 4]);
  await page.keyboard.type('20');
  await expect(received).toHaveValue('20');
  await expect(page.getByTestId('balance-due')).toHaveText('₹610.00');

  const discount = box(page, 'Discount');
  await clickDigits(discount);
  // The second click places the cursor between the digits.
  await clickDigits(discount);
  const [start, end] = await selection(discount);
  expect(start).toBe(end);
  expect(start).toBeGreaterThan(0);
  expect(start).toBeLessThan(4);
  await page.keyboard.press('Home');
  await page.keyboard.press('Delete');
  await page.keyboard.type('5');
  await expect(discount).toHaveValue('5.00');

  // Also after Tab or Enter was there first, and with a click on the name.
  await discount.press('Enter');
  await expect(received).toBeFocused();
  await clickDigits(received);
  await page.keyboard.type('45');
  await expect(received).toHaveValue('45');
  await discount.focus();
  await page.getByText('Received now (₹)', { exact: true }).click();
  await expect(received).toBeFocused();
  await page.keyboard.type('20');
  await expect(received).toHaveValue('20');
  await expect(page.getByTestId('balance-due')).toHaveText('₹605.00');

  await page.keyboard.press('F8');
  await expect(page.getByText(/^Bill .+ saved · ₹625\.00/)).toBeVisible();
  const { invoices } = await backendCommand<Bootstrap>(request, 'bootstrap');
  const saved = await backendCommand<Invoice>(request, 'get_invoice', {
    id: invoices[0].id,
  });
  expect(saved.receivedPaise).toBe('2000');
  expect(saved.balancePaise).toBe('60500');
});

test('Add Party and New Purchase save the amount that was typed after a click (#235)', async ({
  page,
  request,
}) => {
  const { items } = await seedMasters(request);
  await page.goto('/');
  await page.getByRole('button', { name: '+ Add Party', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Add Party', exact: true });
  await box(dialog, 'Party name').fill('Demo Opening — Synthetic');
  await dialog
    .getByRole('combobox', { name: 'Party type' })
    .selectOption({ label: 'Both' });
  const opening = box(dialog, 'Opening Balance (INR)');
  await clickDigits(opening);
  await page.keyboard.type('20');
  await expect(opening).toHaveValue('20');
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
  const { parties } = await backendCommand<Bootstrap>(request, 'bootstrap');
  expect(
    parties.find(({ name }) => name.startsWith('Demo Opening'))
      ?.outstandingPaise,
  ).toBe('2000');

  await goToPage(page, 'New Purchase');
  // The new Party stands on the open bill, so the app asks first.
  await page.getByRole('button', { name: 'Discard', exact: true }).click();
  await page
    .getByRole('combobox', { name: 'Supplier', exact: true })
    .fill('Demo Opening');
  await page.keyboard.press('Enter');
  await page
    .getByRole('combobox', { name: 'Item 1', exact: true })
    .fill(items[0].name);
  await page.keyboard.press('Enter');
  for (const [name, typed] of [
    ['Qty 1', '10'],
    ['Rate 1', '15'],
    ['Discount', '20'],
    ['Other charges (₹)', '7'],
  ]) {
    const field = box(page, name);
    await clickDigits(field);
    await page.keyboard.type(typed);
    await expect(field).toHaveValue(typed);
  }
  // 10 × ₹15 − ₹20 + ₹7.
  await expect(page.getByTestId('purchase-total')).toHaveText('₹137.00');
  await page.keyboard.press('F8');
  await expect(
    page.getByRole('heading', { name: 'Purchase saved', exact: true }),
  ).toBeVisible();
  const saved = await backendCommand<PurchasePage>(request, 'list_purchases', {
    filter: { offset: 0, limit: 10 },
  });
  expect(saved.rows.map((row) => row.totalPaise)).toEqual(['13700']);
});
