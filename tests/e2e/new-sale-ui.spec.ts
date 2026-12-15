import { expect, test } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import type { Invoice, Party } from '../../packages/contracts';
import { backendCommand, seedMasters, syntheticInvoice } from './helpers';

test('New Sale visual checkpoint retains Party history, opening due and real payment controls', async ({
  page,
  request,
}) => {
  expect((await request.post('/__test/reset')).ok()).toBe(true);
  const { items } = await seedMasters(request);
  const party = await backendCommand<Party>(request, 'create_party', {
    input: {
      name: 'Synthetic History Customer',
      city: 'Example City',
      phone: '0000000002',
      address: 'Fictional market',
      creation: {
        idempotencyKey: 'premium-opening',
        openingBalancePaise: '7000',
        openingDate: '2000-01-01',
      },
    },
  });
  for (let day = 1; day <= 5; day++) {
    const input = syntheticInvoice(party, items[0], `premium-history-${day}`);
    input.invoiceDate = `2026-10-${String(day).padStart(2, '0')}`;
    await backendCommand<Invoice>(request, 'create_invoice', { input });
  }
  const input = syntheticInvoice(party, items[0], 'premium-draft', 6);
  input.lines = input.lines.map((line, index) => ({
    ...line,
    itemId: items[index % items.length].id,
    packs: index < 2 ? '2' : '',
    qty: '5',
    ratePaise: '420',
  }));
  input.receivedPaise = '2000';
  input.paymentMethod = 'UPI';
  await backendCommand(request, 'save_draft', { input });
  await page.goto('/');
  await page.getByRole('button', { name: 'Resume draft' }).click();
  const history = page.getByRole('region', { name: 'Party recent invoices' });
  await expect(history.locator('details')).toHaveJSProperty('open', false);
  await history.getByText('Recent Party invoices', { exact: true }).click();
  await expect(history.locator('details')).toHaveJSProperty('open', true);
  await expect(
    page
      .getByRole('region', { name: 'Party recent invoices' })
      .getByRole('row'),
  ).toHaveCount(6);
  await expect(page.locator('.party-outstanding')).toContainText('₹595.00');
  await page.getByLabel('Bill date', { exact: true }).click();
  const stage = process.env.XL_UI_CAPTURE_STAGE ?? 'after';
  if (stage === 'after')
    await expect(page.locator('.draft-chip')).toHaveText(
      /Draft (saved|restored)/,
    );
  await mkdir(`artifacts/ui-redesign/${stage}`, { recursive: true });
  for (const viewport of [
    { width: 1366, height: 768 },
    { width: 1920, height: 1080 },
    { width: 1024, height: 768 },
    { width: 1093, height: 614 }, // 1366x768 / 1.25 logical workspace; not OS DPI proof.
  ]) {
    await page.setViewportSize(viewport);
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(
      page.getByRole('button', { name: 'Save invoice F8', exact: true }),
    ).toBeInViewport({ ratio: 1 });
    await expect(
      page.getByRole('button', { name: 'Save & Print F9', exact: true }),
    ).toBeInViewport({ ratio: 1 });
    await page.screenshot({
      path: `artifacts/ui-redesign/${stage}/new-sale-${viewport.width}.png`,
    });
  }
  await page.setViewportSize({ width: 1366, height: 768 });
  const emptyHistoryResponse = page.waitForResponse((response) => {
    if (!response.url().endsWith('/__test/command')) return false;
    const body = response.request().postDataJSON();
    return (
      body.command === 'item_rate_history' && body.args.itemId === items[1].id
    );
  });
  await page.getByLabel('Rate 2', { exact: true }).focus();
  await page.keyboard.press('Alt+ArrowDown');
  expect((await (await emptyHistoryResponse).json()).result).toEqual([]);
  // Empty price history leaves the operator in Rate without an empty popup.
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByLabel('Rate 2', { exact: true })).toBeFocused();
  // Nothing is open, so Esc works like Cancel / Back (#75). The restored
  // draft is unsaved: it asks first, and Esc again keeps the bill.
  await page.keyboard.press('Escape');
  await expect(
    page.getByRole('dialog', { name: 'Discard unsaved invoice?' }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByLabel('Rate 2', { exact: true })).toBeFocused();
  await page.getByLabel('Rate 1', { exact: true }).focus();
  await page.keyboard.press('Alt+ArrowDown');
  await expect(
    page.getByRole('dialog').getByRole('button', { name: /^Use / }),
  ).toHaveCount(5);
  await page.screenshot({
    path: `artifacts/ui-redesign/${stage}/rate-history.png`,
  });
  await page.keyboard.press('Escape');
  await expect(page.getByLabel('Rate 1', { exact: true })).toBeFocused();
  await expect(
    page.getByLabel('Received now (₹)', { exact: true }),
  ).toHaveValue('20.00');
  await expect(
    page.getByRole('combobox', { name: /Payment method|Paid by/ }),
  ).toHaveValue('UPI');
  await page
    .getByRole('combobox', { name: 'Item 6', exact: true })
    .fill('Demo');
  await expect(page.getByRole('listbox')).toBeVisible();
  await page.screenshot({
    path: `artifacts/ui-redesign/${stage}/item-autocomplete.png`,
  });
  await page.keyboard.press('Escape');
  await expect(page.getByRole('listbox')).toHaveCount(0);
});
