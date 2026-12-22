import { expect, test } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import type {
  Bootstrap,
  Invoice,
  ItemRateHistory,
  PartyInvoiceHistory,
} from '../../packages/contracts';
import {
  assertNoSeriousAccessibilityIssues,
  backendCommand,
  goToPage,
  seedMasters,
  syntheticInvoice,
} from './helpers';

test('master correction preserves identity/history and refreshes invoice lookup through real SQLite bridge', async ({
  page,
  request,
}) => {
  expect((await request.post('/__test/reset')).ok()).toBe(true);
  const { party, items } = await seedMasters(request);
  const saved = await backendCommand<Invoice>(request, 'create_invoice', {
    input: syntheticInvoice(party, items[0], 'master-edit-history'),
  });
  await page.goto('/');
  await goToPage(page, 'Parties');
  await page
    .getByRole('button', { name: `Edit Party ${party.name}`, exact: true })
    .click();
  await expect(page.getByLabel('Opening Balance (INR)')).toHaveCount(0);
  await page
    .getByLabel('Party name', { exact: true })
    .fill('Corrected Synthetic Party');
  await page.getByLabel('Phone (optional)', { exact: true }).fill('000222');
  await page
    .getByRole('textbox', { name: 'Address (optional)', exact: true })
    .fill('Corrected fictional address');
  await page
    .getByLabel('City (optional)', { exact: true })
    .fill('Corrected City');
  await mkdir('artifacts/master-editing/screenshots', { recursive: true });
  await page.screenshot({
    path: 'artifacts/master-editing/screenshots/party-edit.png',
  });
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.screenshot({
    path: 'artifacts/master-editing/screenshots/party-edit-1024.png',
  });
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.screenshot({
    path: 'artifacts/master-editing/screenshots/party-edit-1920.png',
  });
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.getByRole('button', { name: 'Save Party', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(
    page.getByRole('button', {
      name: 'Edit City for Corrected Synthetic Party',
    }),
  ).toBeVisible();
  await page.screenshot({
    path: 'artifacts/master-editing/screenshots/party-register.png',
  });
  await goToPage(page, 'Items');
  await page
    .getByRole('button', { name: `Edit Item ${items[0].name}`, exact: true })
    .click();
  const itemDialog = page.getByRole('dialog', { name: 'Edit Item' });
  await expect(itemDialog.getByLabel('Unit', { exact: true })).toHaveAttribute(
    'readonly',
    '',
  );
  await expect(itemDialog.getByLabel('Qty decimal places')).toBeDisabled();
  await itemDialog
    .getByLabel('Item name', { exact: true })
    .fill('Corrected Synthetic Item');
  await itemDialog.getByLabel('Brand (optional)').fill('Synthetic brand');
  await itemDialog.getByLabel('Packing (optional)').fill('Synthetic carton');
  await itemDialog.getByLabel('Sale rate (₹)').fill('90071992547409.93');
  await page.screenshot({
    path: 'artifacts/master-editing/screenshots/item-edit.png',
  });
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.screenshot({
    path: 'artifacts/master-editing/screenshots/item-edit-1024.png',
  });
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.screenshot({
    path: 'artifacts/master-editing/screenshots/item-edit-1920.png',
  });
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.getByRole('button', { name: 'Save Item', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const boot = await backendCommand<Bootstrap>(request, 'bootstrap');
  expect(boot.parties.find((p) => p.id === party.id)).toMatchObject({
    name: 'Corrected Synthetic Party',
    outstandingPaise: saved.balancePaise,
  });
  expect(boot.items.find((i) => i.id === items[0].id)).toMatchObject({
    name: 'Corrected Synthetic Item',
    saleRatePaise: '9007199254740993',
    unit: items[0].unit,
    qtyPrecision: items[0].qtyPrecision,
  });
  expect(
    await backendCommand<Invoice>(request, 'get_invoice', { id: saved.id }),
  ).toEqual(saved);
  const history = await backendCommand<PartyInvoiceHistory>(
    request,
    'party_invoice_history',
    { partyId: party.id },
  );
  expect(history.invoices[0].id).toBe(saved.id);
  const rates = await backendCommand<ItemRateHistory[]>(
    request,
    'item_rate_history',
    { partyId: party.id, itemId: items[0].id },
  );
  expect(rates[0].ratePaise).toBe('420');
  await page.reload();
  await goToPage(page, /^New Sale/);
  await page
    .getByRole('combobox', { name: 'Party', exact: true })
    .fill('Corrected Synthetic');
  await page
    .getByRole('combobox', { name: 'Party', exact: true })
    .press('ArrowDown');
  await page
    .getByRole('combobox', { name: 'Party', exact: true })
    .press('Enter');
  await expect(
    page.getByRole('combobox', { name: 'Party', exact: true }),
  ).toHaveValue('Corrected Synthetic Party');
  await page
    .getByRole('combobox', { name: 'Item 1', exact: true })
    .fill('Corrected Synthetic');
  await page
    .getByRole('combobox', { name: 'Item 1', exact: true })
    .press('ArrowDown');
  await page
    .getByRole('combobox', { name: 'Item 1', exact: true })
    .press('Enter');
  await expect(
    page.getByRole('textbox', { name: 'Rate 1', exact: true }),
  ).toHaveValue('4.20'); // Party history still wins over new default.
});

test('adding an Item and a Party shows the mistake under its field, saves after the fix and returns the focus', async ({
  page,
  request,
}) => {
  expect((await request.post('/__test/reset')).ok()).toBe(true);
  const { party, items } = await seedMasters(request);
  await page.goto('/');

  await goToPage(page, 'Items');
  const addItem = page.getByRole('button', { name: 'Add Item', exact: true });
  await addItem.click();
  const itemDialog = page.getByRole('dialog', { name: 'Add Item' });
  const itemName = itemDialog.getByLabel('Item name', { exact: true });
  const rate = itemDialog.getByLabel('Sale rate (₹)', { exact: true });
  await rate.fill('4.205');
  await rate.press('Enter');
  await expect(itemName).toHaveAccessibleDescription('Type the Item name.');
  await expect(rate).toHaveAccessibleDescription(
    'Enter a number like 500 or 500.50.',
  );
  await expect(itemDialog.getByRole('alert')).toHaveText(
    'Not saved. Check the fields in red.',
  );
  await expect(itemName).toBeFocused();
  await assertNoSeriousAccessibilityIssues(page);
  // Esc with typed work asks first; Esc again keeps it.
  await page.keyboard.press('Escape');
  const question = page.getByRole('dialog', { name: 'Discard changes?' });
  await expect(question).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(question).toHaveCount(0);
  await expect(itemName).toBeFocused();
  await itemName.fill('Synthetic Added Item');
  await rate.fill('4.20');
  await rate.press('Enter');
  await expect(itemDialog).toHaveCount(0);
  await expect(
    page.getByText('Item added · Synthetic Added Item · ₹4.20 / pcs'),
  ).toBeVisible();
  await expect(addItem).toBeFocused();

  await goToPage(page, 'Parties');
  const addParty = page.getByRole('button', { name: 'Add Party', exact: true });
  await addParty.click();
  const partyDialog = page.getByRole('dialog', { name: 'Add Party' });
  const partyName = partyDialog.getByLabel('Party name', { exact: true });
  await partyName.fill(party.name);
  await partyName.press('Enter');
  await expect(partyName).toHaveAccessibleDescription(
    'This Party name already exists. Type another name.',
  );
  await expect(partyName).toBeFocused();
  await partyName.fill('Synthetic Added Party');
  await partyName.press('Enter');
  await expect(partyDialog).toHaveCount(0);
  await expect(
    page.getByText('Party added · Synthetic Added Party'),
  ).toBeVisible();
  await expect(addParty).toBeFocused();
  const boot = await backendCommand<Bootstrap>(request, 'bootstrap');
  expect(boot.items).toHaveLength(items.length + 1);
  expect(
    boot.items.find((item) => item.name === 'Synthetic Added Item'),
  ).toMatchObject({ saleRatePaise: '420', unit: 'pcs', qtyPrecision: 0 });
  expect(boot.parties).toHaveLength(2);
});
