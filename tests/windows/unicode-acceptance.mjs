/** Native Windows acceptance scenario: Unicode masters, GUI entry, saved snapshots and print text. Uses helpers from native-harness.mjs. */
import assert from 'node:assert/strict';
import {
  elementKey,
  command,
  execute,
  until,
  native,
  start,
  stop,
  field,
  expectActive,
  press,
  type,
  fill,
  screenshot,
  pdf,
} from './native-harness.mjs';

export const unicodeCompatibility = async () => {
  // Non-English synthetic data belongs only in this compatibility scenario.
  const compatibilityParty = {
    name: 'Compatibility नमूना વેપારી 😀',
    address: 'Synthetic पता સરનામું',
    phone: '0000000002',
  };
  const compatibilityItem = {
    name: 'Compatibility चावल ચોખા 😀',
    unit: 'किलो',
    saleRatePaise: '420',
    qtyPrecision: 3,
    brand: 'Synthetic ब्रांड',
    packing: 'Synthetic પેકિંગ',
  };
  const notes = 'Synthetic note: नमूना વેપારી, combining e\u0301.';
  const party = await native('create_party', { input: compatibilityParty });
  const item = await native('create_item', { input: compatibilityItem });
  for (const [field, value] of Object.entries(compatibilityParty))
    assert.equal(party[field], value);
  for (const [field, value] of Object.entries(compatibilityItem))
    assert.equal(item[field], value);
  await command('POST', '/refresh', {});
  await until(
    () => execute(() => !!document.querySelector('input[aria-label="Party"]')),
    'Unicode master reload did not open the English invoice editor',
  );
  const before = await native('bootstrap');
  await press('F2');
  // Select by an ASCII prefix; master values still include their full Unicode.
  await type('Compatibility');
  await press('Enter');
  await expectActive('Item 1');
  await type('Compatibility');
  await press('Enter');
  await expectActive('Packs 1');
  for (const [label, value] of [
    ['Party', compatibilityParty.name],
    ['Item 1', compatibilityItem.name],
  ]) {
    const element = await field(label);
    assert.equal(
      await command('GET', `/element/${element[elementKey]}/property/value`),
      value,
      `Unicode ${label} changed during GUI selection`,
    );
  }
  await fill('Qty 1', '1.25');
  await fill('Rate 1', '4.20');
  await fill('Notes (optional)', notes);
  await press('F8');
  await until(
    () =>
      execute(() => !!document.querySelector('[data-testid="invoice-print"]')),
    'Unicode invoice did not save through the GUI',
  );
  const after = await native('bootstrap');
  assert.equal(after.invoices.length, before.invoices.length + 1);
  assert.equal(after.draft, null);
  const summary = after.invoices.find(
    (row) => !before.invoices.some((old) => old.id === row.id),
  );
  const invoice = await native('get_invoice', { id: summary.id });
  assert.equal(invoice.partyName, compatibilityParty.name);
  assert.equal(invoice.partyAddress, compatibilityParty.address);
  assert.equal(invoice.notes, notes);
  assert.equal(invoice.lines.length, 1);
  for (const [field, value] of [
    ['itemName', compatibilityItem.name],
    ['unit', compatibilityItem.unit],
    ['brand', compatibilityItem.brand],
    ['packing', compatibilityItem.packing],
    ['finalQty', '1.25'],
    ['amountPaise', '525'],
  ])
    assert.equal(invoice.lines[0][field], value);
  assert.equal(invoice.totalPaise, '525');
  const printText = await execute(
    () => document.querySelector('[data-testid="invoice-print"]').textContent,
  );
  for (const text of [
    compatibilityParty.name,
    compatibilityParty.address,
    compatibilityItem.name,
    compatibilityItem.unit,
    compatibilityItem.brand,
    compatibilityItem.packing,
    notes,
  ])
    assert.ok(printText.includes(text), `Unicode print text changed: ${text}`);
  await screenshot('unicode-compatibility-native');
  const output = await pdf(invoice, 'A5', 'unicode-compatibility');
  await stop();
  await start();
  assert.deepEqual(await native('get_invoice', { id: invoice.id }), invoice);
  return {
    invoice,
    pdf: output,
    exactUnicodePrintText: true,
    persistedAfterNativeRestart: true,
    limitation:
      'PDF bytes are exported from Windows WebView2; this check does not independently inspect Unicode glyph rendering or physical print output.',
  };
};
