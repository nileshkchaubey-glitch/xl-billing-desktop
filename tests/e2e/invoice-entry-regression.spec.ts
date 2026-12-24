import { expect, test } from '@playwright/test';
import type { Bootstrap, Invoice, Party } from '../../packages/contracts';
import {
  backendCommand,
  chooseParty,
  goToPage,
  seedMasters,
  syntheticInvoice,
} from './helpers';

test('incomplete draft text and latest notes survive a real Rust restart and require correction before issue', async ({
  page,
  request,
}) => {
  expect((await request.post('/__test/reset')).ok()).toBe(true);
  const { party, items } = await seedMasters(request);
  const initial = syntheticInvoice(party, items[0], 'raw-draft-regression');
  // Start with the legacy envelope to verify backwards-compatible recovery.
  await backendCommand(request, 'save_draft', { input: initial });
  await page.goto('/');
  await page.getByRole('button', { name: 'Resume draft' }).click();
  await page.getByLabel('Bill date', { exact: true }).fill('29/02/2026');
  await page.getByLabel('Due date (optional)', { exact: true }).fill('17/');
  await page.getByLabel('Rate 1', { exact: true }).fill('4.');
  await page.getByLabel('Discount', { exact: true }).fill('1.234');
  await page.getByLabel('Received now (₹)', { exact: true }).fill('');
  await page
    .getByRole('textbox', { name: 'Notes (optional)', exact: true })
    .fill('Latest synthetic note');
  const raw = {
    invoiceDate: '29/02/2026',
    dueDate: '17/',
    lines: [{ itemId: items[0].id, packs: '', qty: '25', rate: '4.' }],
    discount: '1.234',
    received: '',
  };
  await expect
    .poll(
      async () =>
        (await backendCommand<Bootstrap>(request, 'bootstrap')).draft
          ?.editorState,
    )
    .toEqual(raw);
  await page.keyboard.press('F8');
  expect(
    (await backendCommand<Bootstrap>(request, 'bootstrap')).invoices,
  ).toHaveLength(0);
  expect((await request.post('/__test/restart')).ok()).toBe(true);
  await page.reload();
  await page.getByRole('button', { name: 'Resume draft' }).click();
  for (const [label, value] of [
    ['Bill date', raw.invoiceDate],
    ['Due date (optional)', raw.dueDate],
    ['Rate 1', '4.'],
    ['Discount', raw.discount],
    ['Received now (₹)', raw.received],
    ['Notes (optional)', 'Latest synthetic note'],
  ])
    await expect(
      label === 'Notes (optional)'
        ? page.getByRole('textbox', { name: label, exact: true })
        : page.getByLabel(label, { exact: true }),
    ).toHaveValue(value);
  await page.keyboard.press('F8');
  expect(
    (await backendCommand<Bootstrap>(request, 'bootstrap')).invoices,
  ).toHaveLength(0);
  for (const [label, value] of [
    ['Bill date', '15/10/2026'],
    ['Due date (optional)', ''],
    ['Rate 1', '4.20'],
    ['Discount', '0'],
    ['Received now (₹)', '0'],
  ])
    await page.getByLabel(label, { exact: true }).fill(value);
  await page.keyboard.press('F8');
  await expect(
    page.getByRole('button', { name: 'Print invoice', exact: true }),
  ).toBeVisible();
  const state = await backendCommand<Bootstrap>(request, 'bootstrap');
  expect(state.invoices).toHaveLength(1);
  expect(state.draft).toBeNull();
  const issued = await backendCommand<Invoice>(request, 'get_invoice', {
    id: state.invoices[0].id,
  });
  expect(issued.totalPaise).toBe('10500');
  expect(issued.notes).toBe('Latest synthetic note');
});

test('seven invoice rows and the last Item dropdown remain reachable without a clipped desktop grid', async ({
  page,
  request,
}) => {
  expect((await request.post('/__test/reset')).ok()).toBe(true);
  await seedMasters(request);
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'New Sale', exact: true }),
  ).toBeVisible();
  for (let index = 0; index < 6; index += 1) {
    await page.getByRole('button', { name: '+ Add row' }).click();
    // The new Item has the focus and its open list lies over Add row (#227).
    await expect(
      page.getByRole('combobox', { name: `Item ${index + 2}`, exact: true }),
    ).toBeFocused();
    await page.keyboard.press('Escape');
  }
  const lastItem = page.getByRole('combobox', { name: 'Item 7' });
  await lastItem.scrollIntoViewIfNeeded();
  await expect(lastItem).toBeInViewport();
  const gridOverflow = await page
    .locator('.line-table-wrap')
    .evaluate((element) => element.scrollHeight - element.clientHeight);
  expect(gridOverflow).toBeLessThanOrEqual(1);
  await lastItem.fill('Demo');
  const choice = page
    .getByRole('option', { name: /Demo Loose Biscuits/ })
    .first();
  await expect(choice).toBeInViewport({ ratio: 1 });
});

test('a chosen Party and Item stay visible and chosen when Enter only moves on (#200)', async ({
  page,
  request,
}) => {
  expect((await request.post('/__test/reset')).ok()).toBe(true);
  const { items } = await seedMasters(request);
  // Neither the Party nor the Item is the first one in its list.
  const party = await backendCommand<Party>(request, 'create_party', {
    input: { name: 'Test Zebra Traders', address: '', phone: '' },
  });
  await backendCommand(request, 'create_invoice', {
    input: syntheticInvoice(party, items[2], 'keep-chosen-name'),
  });
  await page.goto('/');
  await goToPage(page, 'Sale');
  await page.getByRole('button', { name: /^Invoice actions for/ }).click();
  await page.getByRole('menuitem', { name: 'Duplicate', exact: true }).click();

  const partyBox = page.getByRole('combobox', { name: 'Party', exact: true });
  const itemBox = page.getByRole('combobox', { name: 'Item 1', exact: true });
  await expect(partyBox).toBeFocused();
  await expect(partyBox).toHaveValue(party.name);
  await page.keyboard.press('Enter');
  await expect(itemBox).toBeFocused();
  await expect(itemBox).toHaveValue(items[2].name);
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Packs 1', { exact: true })).toBeFocused();
  await expect(partyBox).toHaveValue(party.name);
  await expect(itemBox).toHaveValue(items[2].name);
  await expect(page.getByLabel('Rate 1', { exact: true })).toHaveValue('4.20');

  // A click selects the whole name, so typing replaces it as before.
  await itemBox.click();
  await expect(itemBox).toHaveValue(items[2].name);
  await page.keyboard.type('Demo Oil');
  await expect(itemBox).toHaveValue('Demo Oil');
  await page.keyboard.press('Enter');
  await expect(itemBox).toHaveValue('Demo Oil');

  await goToPage(page, 'Payment-In');
  await page.getByRole('button', { name: 'Discard', exact: true }).click();
  await chooseParty(page, party.name);
  const amount = page.getByLabel('Receipt amount (₹)', { exact: true });
  await expect(amount).toBeFocused();
  await partyBox.click();
  await expect(partyBox).toHaveValue(party.name);
  await expect(page.getByRole('listbox')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(partyBox).toHaveValue(party.name);
  await expect(amount).toBeFocused();
});
