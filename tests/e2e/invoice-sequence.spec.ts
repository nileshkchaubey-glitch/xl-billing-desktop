import { expect, test } from '@playwright/test';
import type { Bootstrap, Item } from '../../packages/contracts';
import { backendCommand, seedMasters, syntheticInvoice } from './helpers';

test('long units stay in their entry cell and saving allows the next invoice without restart', async ({
  page,
  request,
}) => {
  expect((await request.post('/__test/reset')).ok()).toBe(true);
  const { party, items } = await seedMasters(request);
  const longUnit = await backendCommand<Item>(request, 'create_item', {
    input: {
      name: 'Synthetic long entry unit',
      unit: 'W'.repeat(30),
      saleRatePaise: '420',
      qtyPrecision: 0,
      brand: '',
      packing: '',
    },
  });
  await backendCommand(request, 'save_draft', {
    input: syntheticInvoice(party, longUnit, 'sequence-regression-first'),
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Resume draft' }).click();
  const geometry = await page.locator('.unit-cell').evaluate((cell) => {
    const range = document.createRange();
    range.selectNodeContents(cell);
    const text = range.getBoundingClientRect();
    const bounds = cell.getBoundingClientRect();
    return {
      textLeft: text.left,
      textRight: text.right,
      left: bounds.left,
      right: bounds.right,
    };
  });
  expect(geometry.textLeft).toBeGreaterThanOrEqual(geometry.left);
  expect(geometry.textRight).toBeLessThanOrEqual(geometry.right);
  await page.keyboard.press('F8');
  await expect(
    page.getByRole('button', { name: 'Print invoice', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Parties', exact: true }),
  ).toBeEnabled();
  await page.getByRole('button', { name: '+ New Sale', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('combobox', { name: 'Party', exact: true }),
  ).toBeFocused();
  await page
    .getByRole('combobox', { name: 'Party', exact: true })
    .fill(party.name);
  await page.keyboard.press('Enter');
  await page
    .getByRole('combobox', { name: 'Item 1', exact: true })
    .fill(items[0].name);
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type('25');
  await page.keyboard.press('Tab');
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type('4.20');
  await page.keyboard.press('F8');
  await expect(
    page.getByRole('button', { name: 'Print invoice', exact: true }),
  ).toBeVisible();
  const saved = await backendCommand<Bootstrap>(request, 'bootstrap');
  expect(saved.invoices).toHaveLength(2);
  expect(
    new Set(saved.invoices.map((invoice) => invoice.invoiceNumber)).size,
  ).toBe(2);
  expect(saved.draft).toBeNull();
  await expect(
    page.getByRole('button', { name: 'Sales', exact: true }),
  ).toBeEnabled();
  await page.getByRole('button', { name: 'Sales', exact: true }).click();
  await expect(
    page.getByRole('button', { name: /^Open invoice / }),
  ).toHaveCount(2);
});
