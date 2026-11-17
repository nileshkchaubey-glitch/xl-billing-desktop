import { expect, test } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import type { Bootstrap, Item } from '../../packages/contracts';
import { backendCommand, seedMasters, syntheticInvoice } from './helpers';

test('offline ranked Item search preserves explicit selection, Party, manual rate and draft restart', async ({
  page,
  request,
}) => {
  // Reset the disposable synthetic bridge profile before seeding shared fixtures.
  expect((await request.post('/__test/reset')).ok()).toBe(true);
  const { party } = await seedMasters(request);
  const items: Item[] = [];
  for (const name of [
    'Synthetic Cotton 500ml',
    'Synthetic Cotton 250ml',
    'Synthetic Cotton 250g',
  ]) {
    items.push(
      await backendCommand<Item>(request, 'create_item', {
        input: {
          name,
          unit: 'pcs',
          saleRatePaise: '420',
          qtyPrecision: 0,
          brand: '',
          packing: '',
        },
      }),
    );
  }
  const input = syntheticInvoice(party, items[0], 'smart-search-draft');
  input.lines[0].itemId = '';
  input.lines[0].ratePaise = '4321';
  await backendCommand(request, 'save_draft', { input });
  await page.goto('/');
  await page.getByRole('button', { name: 'Resume draft' }).click();
  await expect(page.locator('.draft-chip')).toHaveText(
    'Draft saved on this device',
  );
  const before = await backendCommand<Bootstrap>(request, 'bootstrap');
  const lookup = page.getByRole('combobox', { name: 'Item 1', exact: true });
  await lookup.fill('250ml cottn');
  await expect(page.getByRole('listbox').getByRole('option')).toHaveCount(1);
  await expect(page.getByRole('listbox').getByRole('option')).toContainText(
    'Synthetic Cotton 250ml',
  );
  await expect(page.getByLabel('Rate 1', { exact: true })).toHaveValue('43.21');
  const afterSearch = await backendCommand<Bootstrap>(request, 'bootstrap');
  expect(afterSearch.draft).toEqual(before.draft);
  expect(afterSearch.items).toEqual(before.items);
  expect(afterSearch.parties).toEqual(before.parties);
  expect(afterSearch.invoices).toEqual(before.invoices);
  await mkdir('artifacts/smart-item-search', { recursive: true });
  for (const viewport of [
    { width: 1024, height: 768 },
    { width: 1366, height: 768 },
    { width: 1920, height: 1080 },
  ]) {
    await page.setViewportSize(viewport);
    await expect(
      page.getByRole('listbox').getByRole('option'),
    ).toBeInViewport();
    await page.screenshot({
      path: `artifacts/smart-item-search/search-${viewport.width}.png`,
    });
  }
  await lookup.press('Tab');
  await expect(page.getByLabel('Packs 1', { exact: true })).toBeFocused();
  await expect(page.getByLabel('Rate 1', { exact: true })).toHaveValue('4.20');
  await page.getByLabel('Rate 1', { exact: true }).fill('88.88');
  await expect(page.locator('.draft-chip')).toHaveText(
    'Draft saved on this device',
  );
  await expect
    .poll(
      async () =>
        (await backendCommand<Bootstrap>(request, 'bootstrap')).draft?.lines[0],
    )
    .toEqual(
      expect.objectContaining({ itemId: items[1].id, ratePaise: '8888' }),
    );
  await page.reload();
  await page.getByRole('button', { name: 'Resume draft' }).click();
  await expect(lookup).toHaveValue('Synthetic Cotton 250ml');
  await expect(page.getByLabel('Rate 1', { exact: true })).toHaveValue('88.88');
  await expect(
    page.getByRole('combobox', { name: 'Party', exact: true }),
  ).toHaveValue(party.name);
  const afterRestart = await backendCommand<Bootstrap>(request, 'bootstrap');
  expect(afterRestart.invoices).toEqual(before.invoices);
  expect(afterRestart.parties).toEqual(before.parties);
});
