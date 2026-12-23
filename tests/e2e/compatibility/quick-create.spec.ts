import { expect, test } from '@playwright/test';
import type { Bootstrap, Invoice } from '../../../packages/contracts';
import {
  assertNoSeriousAccessibilityIssues,
  backendCommand,
  seedMasters,
  syntheticInvoice,
} from '../helpers';

test('Unicode quick create captures live search, retries and cancels safely, and preserves draft and money through restart', async ({
  page,
  request,
}, testInfo) => {
  expect((await request.post('/__test/reset')).ok()).toBe(true);
  const { party, items } = await seedMasters(request);
  const original = await backendCommand<Invoice>(request, 'create_invoice', {
    input: syntheticInvoice(party, items[0], 'quick-original'),
  });
  const history = await backendCommand(request, 'invoice_history', {
    id: original.id,
  });
  const working = {
    ...syntheticInvoice(party, items[0], 'quick-working-key'),
    dueDate: '2026-10-20',
    notes: 'Retain synthetic draft values',
    lines: [
      { itemId: items[0].id, packs: '2', qty: '25', ratePaise: '999' },
      { itemId: items[0].id, packs: '', qty: '7', ratePaise: '500' },
      { itemId: items[0].id, packs: '3', qty: '11', ratePaise: '601' },
    ],
    discount: { kind: 'AMOUNT' as const, value: '123' },
    receivedPaise: '1000',
  };
  await backendCommand(request, 'save_draft', { input: working });
  await page.goto('/');
  await page.getByRole('button', { name: 'Resume draft', exact: true }).click();
  const partyInput = page.getByRole('combobox', { name: 'Party', exact: true });
  await page.getByRole('button', { name: '+ Add Party', exact: true }).click();
  const partyDialog = page.getByRole('dialog', {
    name: 'Add Party',
    exact: true,
  });
  await expect(
    partyDialog.getByLabel('Party name', { exact: true }),
  ).toHaveValue('');
  await partyDialog
    .getByRole('button', { name: 'Cancel', exact: true })
    .click();
  await expect(partyInput).toBeFocused();
  expect(
    (await backendCommand<Bootstrap>(request, 'bootstrap')).parties,
  ).toHaveLength(1);
  const partyName = 'Synthetic Quick Party — શ્રી ट्रेडिंग';
  await partyInput.fill(`  ${partyName}  `);
  await page
    .getByRole('button', { name: '+ Add new Party', exact: true })
    .click();
  await expect(
    partyDialog.getByLabel('Party name', { exact: true }),
  ).toHaveValue(partyName);
  await expect(
    partyDialog.getByLabel('Party name', { exact: true }),
  ).toBeFocused();
  await partyDialog
    .getByLabel('Party name', { exact: true })
    .fill('Cancelled dialog edits');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Discard', exact: true }).click();
  await expect(partyInput).toBeFocused();
  await expect(partyInput).toHaveValue(`  ${partyName}  `);
  await page.keyboard.press('Alt+n');
  await expect(
    partyDialog.getByLabel('Party name', { exact: true }),
  ).toHaveValue(partyName);
  await partyDialog
    .getByLabel('City (optional)', { exact: true })
    .fill('Example City');
  await assertNoSeriousAccessibilityIssues(page);
  await page.screenshot({
    path: testInfo.outputPath('party-query-prefill.png'),
  });
  await partyDialog
    .getByRole('button', { name: 'Create Party', exact: true })
    .click();
  const first = page.getByRole('combobox', { name: 'Item 1', exact: true });
  await expect(first).toBeFocused();
  let state = await backendCommand<Bootstrap>(request, 'bootstrap');
  const createdParty = state.parties.find((p) => p.name === partyName)!;
  expect(createdParty.city).toBe('Example City');
  expect(state.parties).toHaveLength(2);
  // Alt+N explicitly creates even when an existing option is visible; duplicate validation remains mandatory.
  // Typed key by key: the box already shows this name, so fill() changes nothing.
  // F2, not a click: the open Item 1 list can lie over the Party box.
  await page.keyboard.press('F2');
  await expect(partyInput).toBeFocused();
  await page.keyboard.type(partyName);
  await expect(partyInput).toHaveValue(partyName);
  await page.keyboard.press('Alt+n');
  await partyDialog
    .getByRole('button', { name: 'Create Party', exact: true })
    .click();
  await expect(partyDialog.getByRole('alert')).toHaveText(
    'Not saved. Check the fields in red.',
  );
  await expect(
    partyDialog.getByLabel('Party name', { exact: true }),
  ).toHaveAccessibleDescription(
    'This Party name already exists. Type another name.',
  );
  expect(
    (await backendCommand<Bootstrap>(request, 'bootstrap')).parties,
  ).toHaveLength(2);
  await page.keyboard.press('Escape');
  await expect(partyInput).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(first).toBeFocused();
  const second = page.getByRole('combobox', { name: 'Item 2', exact: true });
  await page.keyboard.press('F2');
  await expect(partyInput).toBeFocused();
  for (const label of ['Bill date', 'Due date (optional)']) {
    await page.keyboard.press('Tab');
    await expect(page.getByLabel(label, { exact: true })).toBeFocused();
  }
  await page.keyboard.press('Tab');
  const historyControl = page.locator(
    'details.billing-party-history > summary',
  );
  await expect(historyControl).toHaveText('Recent Party invoices');
  await expect(historyControl).toBeFocused();
  await expect(
    page.locator('details.billing-party-history'),
  ).not.toHaveAttribute('open', '');
  for (const label of ['Item 1', 'Packs 1', 'Qty 1', 'Rate 1']) {
    await page.keyboard.press('Tab');
    await expect(page.getByLabel(label, { exact: true })).toBeFocused();
  }
  await page.keyboard.press('Enter');
  await expect(second).toBeFocused();
  await second.click();
  await page.keyboard.press('Alt+n');
  const itemDialog = page.getByRole('dialog', {
    name: 'Add Item',
    exact: true,
  });
  await expect(itemDialog.getByLabel('Item name', { exact: true })).toHaveValue(
    '',
  );
  await page.keyboard.press('Escape');
  await expect(second).toBeFocused();
  const itemName = 'Synthetic Quick Item — सामान';
  await second.fill(`  ${itemName}  `);
  await page.keyboard.press('Enter');
  await expect(itemDialog.getByLabel('Item name', { exact: true })).toHaveValue(
    itemName,
  );
  await itemDialog.getByLabel('Sale rate (₹)', { exact: true }).fill('-1');
  await itemDialog
    .getByRole('button', { name: 'Create Item', exact: true })
    .click();
  await expect(itemDialog.getByRole('alert')).toBeVisible();
  await expect(itemDialog.getByLabel('Item name', { exact: true })).toHaveValue(
    itemName,
  );
  expect(
    (await backendCommand<Bootstrap>(request, 'bootstrap')).items,
  ).toHaveLength(items.length);
  await itemDialog.getByLabel('Sale rate (₹)', { exact: true }).fill('7.77');
  await page.screenshot({
    path: testInfo.outputPath('row-two-item-prefill.png'),
  });
  await itemDialog
    .getByRole('button', { name: 'Create Item', exact: true })
    .click();
  await expect(page.getByLabel('Packs 2', { exact: true })).toBeFocused();
  await expect(second).toHaveValue(itemName);
  await expect(page.getByLabel('Qty 2', { exact: true })).toHaveValue('7');
  await expect(page.getByLabel('Rate 1', { exact: true })).toHaveValue('9.99');
  await expect(page.getByLabel('Rate 3', { exact: true })).toHaveValue('6.01');
  await expect(page.getByTestId('grand-total')).toHaveText('₹750.99');
  await expect
    .poll(async () => {
      state = await backendCommand<Bootstrap>(request, 'bootstrap');
      return state.draft?.editorState?.lines.map((l) => l.rate);
    })
    .toEqual(['9.99', '7.77', '6.01']);
  const createdItem = state.items.find((i) => i.name === itemName)!;
  expect(state.draft?.idempotencyKey).toBe(working.idempotencyKey);
  expect(state.draft?.partyId).toBe(createdParty.id);
  expect(state.draft?.lines).toEqual([
    working.lines[0],
    { ...working.lines[1], itemId: createdItem.id, ratePaise: '777' },
    working.lines[2],
  ]);
  const draftBeforeRestart = state.draft;
  await request.post('/__test/restart');
  await page.reload();
  await page.getByRole('button', { name: 'Resume draft', exact: true }).click();
  await expect(partyInput).toBeFocused();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('Bill date', { exact: true })).toBeFocused();
  await expect(partyInput).toHaveValue(partyName);
  expect((await backendCommand<Bootstrap>(request, 'bootstrap')).draft).toEqual(
    draftBeforeRestart,
  );
  await expect(second).toHaveValue(itemName);
  await expect(
    page.getByRole('textbox', { name: 'Notes (optional)', exact: true }),
  ).toHaveValue(working.notes);
  await expect(
    page.getByLabel('Due date (optional)', { exact: true }),
  ).toHaveValue('20/10/2026');
  await expect(
    page.getByLabel('Received now (₹)', { exact: true }),
  ).toHaveValue('10.00');
  await page.keyboard.press('F8');
  await expect(
    page.getByRole('button', { name: 'Print invoice', exact: true }),
  ).toBeVisible();
  state = await backendCommand<Bootstrap>(request, 'bootstrap');
  expect(state.draft).toBeNull();
  expect(state.invoices).toHaveLength(2);
  const saved = await backendCommand<Invoice>(request, 'get_invoice', {
    id: state.invoices.find((i) => i.id !== original.id)!.id,
  });
  expect(saved.totalPaise).toBe('75099');
  expect(saved.receivedPaise).toBe('1000');
  expect(saved.balancePaise).toBe('74099');
  expect(saved.lines.map((l) => l.finalQty)).toEqual(['50', '7', '33']);
  expect(saved.partyId).toBe(createdParty.id);
  expect(
    await backendCommand<Invoice>(request, 'get_invoice', { id: original.id }),
  ).toEqual(original);
  expect(
    await backendCommand(request, 'invoice_history', { id: original.id }),
  ).toEqual(history);
  expect(state.parties.find((p) => p.id === party.id)?.outstandingPaise).toBe(
    '10500',
  );
  expect(
    state.parties.find((p) => p.id === createdParty.id)?.outstandingPaise,
  ).toBe('74099');
});

for (const count of [3, 7, 41]) {
  test(`quick create returns to the originating Packs cell in a ${count}-row DETAILS grid`, async ({
    page,
    request,
  }, testInfo) => {
    expect((await request.post('/__test/reset')).ok()).toBe(true);
    const { party, items } = await seedMasters(request);
    const working = syntheticInvoice(
      party,
      items[0],
      `quick-row-${count}`,
      count,
    );
    await backendCommand(request, 'save_preferences', {
      input: {
        density: 'COMFORTABLE',
        salesColumns: 'STANDARD',
        entryColumns: 'DETAILS',
      },
    });
    await backendCommand(request, 'save_draft', { input: working });
    await page.goto('/');
    await page
      .getByRole('button', { name: 'Resume draft', exact: true })
      .click();
    const input = page.getByRole('combobox', {
      name: `Item ${count}`,
      exact: true,
    });
    await input.fill(`Synthetic Created Row ${count}`);
    const add = page.getByRole('button', {
      name: '+ Add new Item',
      exact: true,
    });
    await expect(add).toBeVisible();
    const box = await add.boundingBox();
    const footer = await page.locator('.invoice-actions').boundingBox();
    expect(box!.y + box!.height).toBeLessThanOrEqual(footer!.y);
    await add.click();
    const dialog = page.getByRole('dialog', { name: 'Add Item', exact: true });
    await expect(dialog.getByLabel('Item name', { exact: true })).toHaveValue(
      `Synthetic Created Row ${count}`,
    );
    await page.keyboard.press('Escape');
    await expect(input).toBeFocused();
    await expect(input).toHaveValue(`Synthetic Created Row ${count}`);
    await page.keyboard.press('Alt+n');
    await dialog.getByLabel('Sale rate (₹)', { exact: true }).fill('4.20');
    await dialog
      .getByRole('button', { name: 'Create Item', exact: true })
      .click();
    const packs = page.getByLabel(`Packs ${count}`, { exact: true });
    await expect(packs).toBeFocused();
    const bounds = await packs.boundingBox();
    const grid = await page.locator('.line-table-wrap').boundingBox();
    const header = await page.locator('.line-table-wrap thead').boundingBox();
    expect(bounds!.y).toBeGreaterThanOrEqual(header!.y + header!.height - 1);
    expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(
      grid!.y + grid!.height + 1,
    );
    await expect
      .poll(
        async () =>
          (await backendCommand<Bootstrap>(request, 'bootstrap')).draft?.lines
            .length,
      )
      .toBe(count);
    const result = await backendCommand<Bootstrap>(request, 'bootstrap');
    expect(result.draft?.idempotencyKey).toBe(working.idempotencyKey);
    expect(result.draft?.lines.slice(0, -1)).toEqual(
      working.lines.slice(0, -1),
    );
    await testInfo.attach('quick-create-origin-geometry.json', {
      body: JSON.stringify({ count, bounds, grid, header, add: box }),
      contentType: 'application/json',
    });
  });
}
