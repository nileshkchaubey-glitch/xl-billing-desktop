/** Actual Tauri IPC and GUI on a newly created harness-owned synthetic profile. */
import assert from 'node:assert/strict';

export async function masterEditingAcceptance({
  native,
  execute,
  until,
  click,
  button,
  fill,
  screenshot,
  start,
  stop,
}) {
  assert.ok(
    process.env.XL_WINDOWS_PROFILE_DIR,
    'Never open the installed default profile',
  );
  const boot = await native('bootstrap'),
    party = boot.parties[0],
    item = boot.items[0];
  assert.equal(boot.invoices.length, 0);
  const saved = await native('create_invoice', {
    input: {
      idempotencyKey: 'synthetic-master-history',
      partyId: party.id,
      invoiceDate: '2026-10-01',
      dueDate: null,
      notes: 'Synthetic master editing only',
      lines: [{ itemId: item.id, packs: '2', qty: '5', ratePaise: '12345' }],
      discount: { kind: 'AMOUNT', value: '0' },
      receivedPaise: '0',
      paymentMethod: 'Cash',
    },
  });
  const history = await native('party_invoice_history', { partyId: party.id });
  const rates = await native('item_rate_history', {
    partyId: party.id,
    itemId: item.id,
  });
  await click(await button('Parties'));
  await click(await button(`Edit Party ${party.name}`));
  await fill('Party name', 'Corrected Synthetic Party');
  await fill('Phone (optional)', '000222');
  await fill('Address (optional)', 'Corrected fictional address');
  await fill('City (optional)', 'Corrected City');
  await screenshot('native-master-party-edit');
  await click(await button('Save Party'));
  await until(
    () => execute(() => !document.querySelector('[role="dialog"]')),
    'Party update did not finish',
  );
  await click(await button('Items'));
  await click(await button(`Edit Item ${item.name}`));
  await fill('Item name', 'Corrected Synthetic Item');
  await fill('Brand (optional)', 'Synthetic changed brand');
  await fill('Packing (optional)', 'Synthetic changed pack');
  await fill('Sale rate (₹)', '90071992547409.93');
  await screenshot('native-master-item-edit');
  await click(await button('Save Item'));
  await until(
    () => execute(() => !document.querySelector('[role="dialog"]')),
    'Item update did not finish',
  );
  const after = await native('bootstrap');
  assert.equal(
    after.parties.find((p) => p.id === party.id).outstandingPaise,
    saved.balancePaise,
  );
  const changed = after.items.find((i) => i.id === item.id);
  assert.equal(changed.saleRatePaise, '9007199254740993');
  assert.equal(changed.unit, item.unit);
  assert.equal(changed.qtyPrecision, item.qtyPrecision);
  assert.deepEqual(await native('get_invoice', { id: saved.id }), saved);
  assert.deepEqual(
    await native('party_invoice_history', { partyId: party.id }),
    history,
  );
  assert.deepEqual(
    await native('item_rate_history', { partyId: party.id, itemId: item.id }),
    rates,
  );
  await stop();
  await start();
  const restarted = await native('bootstrap');
  assert.deepEqual(restarted.parties, after.parties);
  assert.deepEqual(restarted.items, after.items);
  assert.deepEqual(await native('get_invoice', { id: saved.id }), saved);
  assert.deepEqual(
    await native('item_rate_history', { partyId: party.id, itemId: item.id }),
    rates,
  );
  return {
    partyIdPreserved: true,
    itemIdPreserved: true,
    exactRate: '9007199254740993',
    unitPrecisionUnchanged: true,
    originalInvoiceUnchanged: true,
    historyUnchanged: true,
    restart: true,
  };
}
