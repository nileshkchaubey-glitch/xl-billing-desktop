import { expect, test } from '@playwright/test';
import type { Bootstrap, Invoice, Party } from '../../../packages/contracts';
import {
  assertNoSeriousAccessibilityIssues,
  backendCommand,
  seedMasters,
  syntheticInvoice,
} from '../helpers';

test.beforeEach(async ({ request, page }) => {
  expect((await request.post('/__test/reset')).ok()).toBe(true);
  await page.clock.setFixedTime(new Date('2026-10-16T06:00:00Z'));
});

test('structured Unicode City creation, maintenance and keyboard lookup preserve draft and issued snapshots', async ({
  page,
  request,
}, testInfo) => {
  const { party: legacy, items } = await seedMasters(request);
  expect(legacy.city).toBe('');
  await page.goto('/');
  const picker = page.getByRole('combobox', { name: 'Party', exact: true });
  await picker.fill(legacy.name);
  const legacyOption = page.getByRole('option', {
    name: new RegExp(legacy.name),
  });
  await expect(legacyOption).toContainText('City not provided');
  await expect(legacyOption).toContainText('Current outstanding: ₹0.00');
  await expect(legacyOption).toContainText(`Address: ${legacy.address}`);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Parties', exact: true }).click();
  await page.getByRole('button', { name: 'Add Party', exact: true }).click();
  const create = page.getByRole('dialog', { name: 'Add Party', exact: true });
  const name = 'Synthetic City QA — શ્રી ट्रेडिंग';
  const city = 'અમદાવાદ — जयपुर';
  await create.getByLabel('Party name', { exact: true }).fill(name);
  await create
    .getByLabel('City (optional)', { exact: true })
    .fill(`  ${city}  `);
  await create
    .getByLabel('Phone (optional)', { exact: true })
    .fill('0000000087');
  await create
    .getByLabel('Address (optional)', { exact: true })
    .fill('42 Fictional Road — Address is not City');
  await create
    .getByRole('button', { name: 'Create Party', exact: true })
    .click();
  await expect(create).toBeHidden();
  const state = await backendCommand<Bootstrap>(request, 'bootstrap');
  const party = state.parties.find((row) => row.name === name)!;
  expect(party.city).toBe(city);
  const saved = await backendCommand<Invoice>(request, 'create_invoice', {
    input: {
      ...syntheticInvoice(party, items[0], 'city-snapshot'),
      receivedPaise: '2500',
    },
  });
  const history = await backendCommand(request, 'invoice_history', {
    id: saved.id,
  });
  const updatedCity = 'વડોદરા — उदयपुर';
  await page
    .getByRole('button', { name: `Select Party ${name}`, exact: true })
    .click();
  await page
    .getByRole('button', { name: `Edit City for ${name}`, exact: true })
    .click();
  const edit = page.getByRole('dialog', {
    name: 'Edit Party City',
    exact: true,
  });
  await expect(edit.getByLabel('City (optional)', { exact: true })).toHaveValue(
    city,
  );
  await edit.getByLabel('City (optional)', { exact: true }).fill(updatedCity);
  await assertNoSeriousAccessibilityIssues(page);
  await edit.getByRole('button', { name: 'Save City', exact: true }).click();
  await expect(edit).toBeHidden();
  const maintained = (
    await backendCommand<Bootstrap>(request, 'bootstrap')
  ).parties.find((row) => row.id === party.id)!;
  expect(maintained).toEqual({
    ...party,
    city: updatedCity,
    outstandingPaise: '8000',
  });
  expect(
    await backendCommand<Invoice>(request, 'get_invoice', { id: saved.id }),
  ).toEqual(saved);
  expect(
    await backendCommand(request, 'invoice_history', { id: saved.id }),
  ).toEqual(history);
  await page.getByLabel('Search Parties', { exact: true }).fill('ઉદય');
  const directoryParty = page.getByRole('button', {
    name: `Select Party ${name}`,
    exact: true,
  });
  await expect(directoryParty).toHaveCount(0);
  await page.getByLabel('Search Parties', { exact: true }).fill('उदयपुर');
  await expect(directoryParty).toBeVisible();
  await page.getByRole('button', { name: 'New Sale F2', exact: true }).click();
  await expect(picker).toBeFocused();
  await picker.fill('उदयपुर');
  const option = page.getByRole('option', { name: new RegExp(name) });
  await expect(option).toContainText(`City: ${updatedCity}`);
  await expect(option).toContainText('Current outstanding: ₹80.00');
  await expect(option).toHaveAttribute('aria-selected', 'true');
  await expect(picker).toHaveAttribute(
    'aria-activedescendant',
    (await option.getAttribute('id')) as string,
  );
  await page.screenshot({
    path: testInfo.outputPath('city-keyboard-picker.png'),
  });
  await assertNoSeriousAccessibilityIssues(page);
  await page.keyboard.press('Enter');
  const item = page.getByRole('combobox', { name: 'Item 1', exact: true });
  await expect(item).toBeFocused();
  await item.fill(items[0].name);
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Packs 1', { exact: true })).toBeFocused();
  await page.keyboard.press('Tab');
  await page.getByLabel('Qty 1', { exact: true }).fill('50');
  await page.getByLabel('Received now (₹)', { exact: true }).fill('10.00');
  await expect
    .poll(async () => {
      const draft = (await backendCommand<Bootstrap>(request, 'bootstrap'))
        .draft;
      return {
        partyId: draft?.partyId,
        qty: draft?.lines[0].qty,
        received: draft?.receivedPaise,
        editorQty: draft?.editorState?.lines[0].qty,
      };
    })
    .toEqual({
      partyId: party.id,
      qty: '50',
      received: '1000',
      editorQty: '50',
    });
  // A current master edit must not rewrite a saved snapshot or the draft's identity and money.
  await backendCommand<Party>(request, 'update_party_city', {
    input: { partyId: party.id, city: 'Surat — સુરત' },
  });
  await request.post('/__test/restart');
  await page.reload();
  await page.getByRole('button', { name: 'Resume draft', exact: true }).click();
  await expect(picker).toHaveValue(name);
  await expect(page.getByLabel('Qty 1', { exact: true })).toHaveValue('50');
  await expect(
    page.getByLabel('Received now (₹)', { exact: true }),
  ).toHaveValue('10.00');
  await page.keyboard.press('F2');
  await expect(picker).toBeFocused();
  expect(
    (await backendCommand<Bootstrap>(request, 'bootstrap')).parties.find(
      (row) => row.id === party.id,
    )?.city,
  ).toBe('Surat — સુરત');
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type('સુરત');
  await expect(picker).toHaveValue('સુરત');
  await expect(
    page.getByRole('option', { name: new RegExp(name) }),
  ).toContainText('City: Surat — સુરત');
  await page.keyboard.press('Tab');
  await expect(item).toBeFocused();
  await page.keyboard.press('F8');
  await expect(
    page.getByRole('button', { name: 'Print invoice', exact: true }),
  ).toBeVisible();
  const finalState = await backendCommand<Bootstrap>(request, 'bootstrap');
  expect(finalState.draft).toBeNull();
  const next = await backendCommand<Invoice>(request, 'get_invoice', {
    id: finalState.invoices.find((row) => row.id !== saved.id)!.id,
  });
  expect(next.partyId).toBe(party.id);
  expect(next.totalPaise).toBe('21000');
  expect(next.receivedPaise).toBe('1000');
  expect(next.balancePaise).toBe('20000');
  expect(
    await backendCommand<Invoice>(request, 'get_invoice', { id: saved.id }),
  ).toEqual(saved);
});

test('Party dropdown current outstanding refreshes from Rust after GUI receipt, reversal and restart', async ({
  page,
  request,
}, testInfo) => {
  const { party: legacy, items } = await seedMasters(request);
  const party = await backendCommand<Party>(request, 'update_party_city', {
    input: { partyId: legacy.id, city: 'Synthetic Balance City' },
  });
  const first = await backendCommand<Invoice>(request, 'create_invoice', {
    input: syntheticInvoice(party, items[0], 'city-receipt-first'),
  });
  const second = await backendCommand<Invoice>(request, 'create_invoice', {
    input: syntheticInvoice(party, items[0], 'city-receipt-second'),
  });
  await page.goto('/');
  const picker = page.getByRole('combobox', { name: 'Party', exact: true });
  await picker.fill('balance city');
  await expect(
    page.getByRole('option', { name: new RegExp(party.name) }),
  ).toContainText('Current outstanding: ₹210.00');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Payment-In', exact: true }).click();
  await page.getByRole('combobox', { name: /^Party/ }).selectOption(party.id);
  await page.getByLabel('Receipt amount (₹)', { exact: true }).fill('100.00');
  await page
    .getByLabel('Reference', { exact: true })
    .fill('Synthetic City receipt');
  await page
    .getByLabel(`Allocate to ${first.invoiceNumber}`, { exact: true })
    .fill('40.00');
  await page
    .getByLabel(`Allocate to ${second.invoiceNumber}`, { exact: true })
    .fill('60.00');
  await page.getByRole('button', { name: 'Save receipt', exact: true }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'saved: ₹100.00' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'New Sale F2', exact: true }).click();
  await picker.fill('balance city');
  await expect(
    page.getByRole('option', { name: new RegExp(party.name) }),
  ).toContainText('Current outstanding: ₹110.00');
  expect(
    (await backendCommand<Bootstrap>(request, 'bootstrap')).parties.find(
      (row) => row.id === party.id,
    )?.outstandingPaise,
  ).toBe('11000');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Payment-In', exact: true }).click();
  await page.getByRole('button', { name: 'Reverse', exact: true }).click();
  const reversal = page.getByRole('dialog', { name: 'Reverse receipt?' });
  await reversal
    .getByLabel('Reason for reversal', { exact: true })
    .fill('Synthetic City reversal');
  await reversal
    .getByRole('button', { name: 'Reverse receipt', exact: true })
    .click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Receipt reversed' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'New Sale F2', exact: true }).click();
  await picker.fill('balance city');
  await expect(
    page.getByRole('option', { name: new RegExp(party.name) }),
  ).toContainText('Current outstanding: ₹210.00');
  await request.post('/__test/restart');
  await page.reload();
  await expect(picker).toBeFocused();
  await picker.fill('BALANCE CITY');
  const option = page.getByRole('option', { name: new RegExp(party.name) });
  await expect(option).toContainText('Current outstanding: ₹210.00');
  await page.screenshot({
    path: testInfo.outputPath('city-balance-reconciled.png'),
  });
  await assertNoSeriousAccessibilityIssues(page);
  await page.keyboard.press('Escape');
  await expect(
    page.getByRole('listbox', { name: 'Party choices', exact: true }),
  ).toBeHidden();
  await page.keyboard.press('Tab');
});
