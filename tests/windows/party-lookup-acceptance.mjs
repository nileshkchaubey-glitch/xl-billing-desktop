/** Native Windows acceptance scenario: Party City lookup, quick-create from search and running balance. Uses helpers from native-harness.mjs. */
import assert from 'node:assert/strict';
import {
  elementKey,
  partyInput,
  fixtures,
  command,
  execute,
  until,
  native,
  start,
  stop,
  keepDraftAndWaitForCleanExit,
  field,
  button,
  click,
  expectActive,
  press,
  type,
  replace,
  fill,
  chooseParty,
  screenshot,
  newSale,
  pdf,
} from './native-harness.mjs';

export const cityLookupAndBalance = async () => {
  await click(await button('Parties'));
  await click(await button('Add Party'));
  const name = 'Synthetic City QA — શ્રી ट्रेडिंग';
  const city = 'અમદાવાદ — जयपुर';
  const address = '42 Fictional Road — Address is not City';
  await fill('Party name', name);
  await fill('City (optional)', `  ${city}  `);
  await fill('Phone (optional)', '0000000087');
  await fill('Address (optional)', address);
  await click(await button('Create Party'));
  await until(
    () => execute(() => !document.querySelector('[role="dialog"]')),
    'Native City Party creation did not complete',
  );
  let state = await native('bootstrap');
  let party = state.parties.find((row) => row.name === name);
  assert.ok(party);
  assert.equal(party.city, city);
  const legacy = state.parties.find((row) => row.name === partyInput.name);
  assert.equal(
    legacy.city,
    '',
    'Old create requests must retain blank structured City',
  );
  const assertPicker = async (
    query,
    expectedCity,
    expectedOutstanding,
    expectedName = name,
  ) => {
    await press('F2');
    await expectActive('Party');
    await replace(query);
    const input = await field('Party');
    assert.equal(
      await command('GET', `/element/${input[elementKey]}/property/value`),
      query,
      'Party lookup must replace the prior selected name with the exact search query',
    );
    const choice = await until(
      () =>
        execute(
          (target) =>
            [...document.querySelectorAll('[role="option"]')].find((node) =>
              node.textContent.includes(target),
            ),
          expectedName,
        ),
      `Native Party lookup did not match ${query}`,
    );
    const actual = await execute((node) => {
      const r = node.getBoundingClientRect();
      const input = document.querySelector('input[aria-label="Party"]');
      return {
        text: node.textContent,
        selected: node.getAttribute('aria-selected'),
        activeId: input.getAttribute('aria-activedescendant'),
        id: node.id,
        visible:
          r.top >= 0 &&
          r.bottom <= innerHeight &&
          node.contains(
            document.elementFromPoint(
              r.left + r.width / 2,
              r.top + r.height / 2,
            ),
          ),
      };
    }, choice);
    assert.ok(actual.text.includes(expectedCity));
    assert.ok(
      actual.text.includes(`Current outstanding: ${expectedOutstanding}`),
    );
    assert.equal(actual.selected, 'true');
    assert.equal(actual.activeId, actual.id);
    assert.equal(actual.visible, true);
    return actual;
  };
  await newSale();
  await assertPicker(
    legacy.name,
    'City not provided',
    `₹${(BigInt(legacy.outstandingPaise) / 100n).toLocaleString('en-IN')}.${(BigInt(legacy.outstandingPaise) % 100n).toString().padStart(2, '0')}`,
    legacy.name,
  );
  await press('Escape');
  await assertPicker('जयपुर', `City: ${city}`, '₹0.00');
  await press('Enter');
  await expectActive('Item 1');
  await type(fixtures[0].name);
  await press('Enter');
  await expectActive('Packs 1');
  await press('Tab');
  await replace('25');
  await fill('Received now (₹)', '25.00');
  await press('F8');
  await until(
    () =>
      execute(() => !!document.querySelector('[data-testid="invoice-print"]')),
    'City invoice did not save',
  );
  state = await native('bootstrap');
  const summary = state.invoices.find((row) => row.partyName === name);
  const invoice = await native('get_invoice', { id: summary.id });
  const originalHistory = await native('invoice_history', {
    id: invoice.id,
  });
  assert.equal(invoice.totalPaise, '10500');
  assert.equal(invoice.balancePaise, '8000');
  assert.equal(invoice.partyAddress, address);
  await click(await button('Parties'));
  await click(await button(`Select Party ${name}`));
  await click(await button(`Edit City for ${name}`));
  await fill('City (optional)', 'વડોદરા — उदयपुर');
  await click(await button('Save City'));
  await until(
    () => execute(() => !document.querySelector('[role="dialog"]')),
    'Native City maintenance did not complete',
  );
  party = (await native('bootstrap')).parties.find(
    (row) => row.id === party.id,
  );
  assert.equal(party.city, 'વડોદરા — उदयपुर');
  assert.equal(party.address, address);
  assert.equal(party.phone, '0000000087');
  assert.equal(party.name, name);
  assert.deepEqual(await native('get_invoice', { id: invoice.id }), invoice);
  assert.deepEqual(
    await native('invoice_history', { id: invoice.id }),
    originalHistory,
  );
  await newSale();
  await assertPicker('उदयपुर', 'City: વડોદરા — उदयपुर', '₹80.00');
  await screenshot('party-city-keyboard-native');
  await press('Escape');
  await click(await button('Payment-In'));
  await chooseParty(party.name);
  await fill('Receipt amount (₹)', '30.00');
  await fill('Reference', 'Synthetic City receipt');
  await fill(`Allocate to ${invoice.invoiceNumber}`, '30.00');
  await click(await button('Save receipt'));
  await until(
    () =>
      execute(() =>
        [...document.querySelectorAll('[role="status"]')].some((node) =>
          node.textContent.includes('saved: ₹30.00'),
        ),
      ),
    'Native City receipt did not complete',
  );
  await newSale();
  await assertPicker('उदयपुर', 'City: વડોદરા — उदयपुर', '₹50.00');
  assert.equal(
    (await native('bootstrap')).parties.find((row) => row.id === party.id)
      .outstandingPaise,
    '5000',
  );
  await press('Escape');
  await click(await button('Payment-In'));
  const receipt = (
    await native('list_payments', {
      filter: {
        partyId: party.id,
        fromDate: null,
        toDate: null,
        offset: 0,
        limit: 100,
      },
    })
  ).rows.find((row) => row.reference === 'Synthetic City receipt');
  assert.ok(receipt);
  const reverse = await until(
    () =>
      execute((id) => {
        const identity = [...document.querySelectorAll('.receipt-id-tag')].find(
          (node) => node.getAttribute('aria-label') === `Receipt ID ${id}`,
        );
        return [
          ...(identity?.closest('tr')?.querySelectorAll('button') ?? []),
        ].find(
          (node) => node.textContent.trim() === 'Reverse' && !node.disabled,
        );
      }, receipt.id),
    'Native City receipt row unavailable',
  );
  await click(reverse);
  await fill('Reason for reversal', 'Synthetic City acceptance correction');
  await click(await button('Reverse receipt'));
  await until(
    () =>
      execute(() =>
        document
          .querySelector('.toast')
          ?.textContent.includes('Receipt reversed'),
      ),
    'Native City reversal did not complete',
  );
  await newSale();
  await assertPicker('उदयपुर', 'City: વડોદરા — उदयपुर', '₹80.00');
  await press('Tab');
  await expectActive('Item 1');
  await type(fixtures[0].name);
  await press('Enter');
  await fill('Qty 1', '50');
  await fill('Received now (₹)', '10.00');
  await until(async () => {
    const draft = (await native('bootstrap')).draft;
    return (
      draft?.partyId === party.id &&
      draft.lines[0].qty === '50' &&
      draft.receivedPaise === '1000' &&
      draft.editorState?.lines[0].qty === '50'
    );
  }, 'Native City draft was not fully flushed');
  const draft = (await native('bootstrap')).draft;
  await native('update_party_city', {
    input: { partyId: party.id, city: 'Surat — સુરત' },
  });
  await native('plugin:window|close', { label: 'main' });
  const closeExit = await keepDraftAndWaitForCleanExit(
    'Party City working draft',
  );
  await stop();
  await start();
  await click(await button('Resume draft'));
  await expectActive('Party');
  const restarted = await native('bootstrap');
  assert.deepEqual(restarted.draft, draft);
  assert.equal(
    restarted.parties.find((row) => row.id === party.id).city,
    'Surat — સુરત',
  );
  await assertPicker('સુરત', 'City: Surat — સુરત', '₹80.00');
  await press('Enter');
  await expectActive('Item 1');
  await screenshot('party-city-draft-restored-native');
  await press('F8');
  await until(
    () =>
      execute(() => !!document.querySelector('[data-testid="invoice-print"]')),
    'Native City restored draft did not save',
  );
  const final = await native('bootstrap');
  assert.equal(final.draft, null);
  const next = final.invoices.find(
    (row) => row.partyName === name && row.id !== invoice.id,
  );
  const nextInvoice = await native('get_invoice', { id: next.id });
  assert.equal(nextInvoice.partyId, party.id);
  assert.equal(nextInvoice.totalPaise, '21000');
  assert.equal(nextInvoice.receivedPaise, '1000');
  assert.equal(nextInvoice.balancePaise, '20000');
  assert.deepEqual(await native('get_invoice', { id: invoice.id }), invoice);
  assert.deepEqual(
    await native('invoice_history', { id: invoice.id }),
    originalHistory,
  );
  assert.equal((await native('health')).schemaVersion, 15);
  return {
    partyId: party.id,
    unicodeCity: city,
    maintainedCity: 'વડોદરા — उदयपुर',
    restartedCity: 'Surat — સુરત',
    outstandingPaise: ['8000', '5000', '8000'],
    legacyCityBlank: true,
    nativeKeyboardAndActiveDescendant: true,
    immutableInvoiceAndHistory: true,
    restoredDraft: {
      partyId: draft.partyId,
      qty: draft.lines[0].qty,
      receivedPaise: draft.receivedPaise,
    },
    restoredInvoice: {
      id: nextInvoice.id,
      totalPaise: nextInvoice.totalPaise,
      receivedPaise: nextInvoice.receivedPaise,
      balancePaise: nextInvoice.balancePaise,
    },
    closeExit,
  };
};

export const quickCreateFromSearch = async () => {
  const before = await native('bootstrap');
  // WebDriver commands share one session and must complete in sequence.
  const oldInvoices = [];
  for (const row of before.invoices)
    oldInvoices.push(await native('get_invoice', { id: row.id }));
  const existingItem = before.items.find(
    (row) => row.name === fixtures[0].name,
  );
  assert.ok(existingItem);
  const value = async (label) => {
    const node = await field(label);
    return command('GET', `/element/${node[elementKey]}/property/value`);
  };
  const closed = () =>
    until(
      () => execute(() => !document.querySelector('[role="dialog"]')),
      'Quick create dialog did not close',
    );
  await newSale();
  await click(await button('+ Add Party'));
  await expectActive('Party name');
  assert.equal(await value('Party name'), '');
  await click(await button('Cancel'));
  await expectActive('Party');
  const partyName = 'Synthetic Quick Party — શ્રી ट्रेडिंग';
  await replace(`  ${partyName}  `);
  await click(await button('+ Add new Party'));
  await expectActive('Party name');
  assert.equal(await value('Party name'), partyName);
  await replace('Discarded synthetic dialog edits');
  await press('Escape');
  await click(await button('Discard'));
  await expectActive('Party');
  assert.equal(await value('Party'), `  ${partyName}  `);
  assert.equal(
    (await native('bootstrap')).parties.length,
    before.parties.length,
  );
  await press('n', 'Alt');
  await expectActive('Party name');
  assert.equal(await value('Party name'), partyName);
  await fill('City (optional)', 'Example City');
  await screenshot('quick-party-name-prefill-native');
  await click(await button('Create Party'));
  await closed();
  await expectActive('Item 1');
  let state = await native('bootstrap');
  const party = state.parties.find((row) => row.name === partyName);
  assert.ok(party);
  assert.equal(party.city, 'Example City');
  assert.equal(state.parties.length, before.parties.length + 1);
  await press('F2');
  await expectActive('Party');
  await replace(partyName);
  await press('n', 'Alt');
  await expectActive('Party name');
  await click(await button('Create Party'));
  await until(
    () =>
      execute(
        () =>
          [...document.querySelectorAll('[role="alert"]')].some((node) =>
            node.textContent.includes('Not saved'),
          ) &&
          [...document.querySelectorAll('.field-problem')].some((node) =>
            node.textContent.includes('already exists'),
          ),
      ),
    'Quick create duplicate Party was not refused',
  );
  assert.equal(
    (await native('bootstrap')).parties.length,
    before.parties.length + 1,
  );
  await press('Escape');
  await expectActive('Party');
  await press('Enter');
  await expectActive('Item 1');
  const amounts = [
    { packs: '2', qty: '25', rate: '9.99' },
    { packs: '', qty: '7', rate: '5.00' },
    { packs: '3', qty: '11', rate: '6.01' },
  ];
  for (const [index, row] of amounts.entries()) {
    await expectActive(`Item ${index + 1}`);
    await replace(fixtures[0].name);
    await press('Enter');
    await fill(`Packs ${index + 1}`, row.packs);
    await fill(`Qty ${index + 1}`, row.qty);
    await fill(`Rate ${index + 1}`, row.rate);
    if (index < amounts.length - 1) await press('Enter');
  }
  await fill('Discount', '1.23');
  await fill('Received now (₹)', '10.00');
  await fill('Notes (optional)', 'Retain synthetic quick-create draft values');
  await until(async () => {
    const d = (await native('bootstrap')).draft;
    return (
      d?.lines.length === 3 &&
      d.editorState?.lines.map((row) => row.rate).join('|') ===
        '9.99|5.00|6.01' &&
      d.receivedPaise === '1000' &&
      d.discount.value === '123'
    );
  }, 'Original quick-create draft values were not flushed');
  const originalKey = (await native('bootstrap')).draft.idempotencyKey;
  // Reach the existing row through normal entry navigation before clicking.
  // WebDriver's automatic click-scroll alone can place it under sticky ths.
  await press('F2');
  await expectActive('Party');
  for (const label of ['Bill date', 'Due date (optional)']) {
    await press('Tab');
    await expectActive(label);
  }
  // Focus Mode keeps the collapsed Party history keyboard-accessible.
  await press('Tab');
  await until(
    () =>
      execute(() => {
        const summary = document.querySelector(
          'details.billing-party-history > summary',
        );
        return (
          summary !== null &&
          document.activeElement === summary &&
          summary.textContent.trim() === 'Recent Party invoices' &&
          !summary.parentElement.open
        );
      }),
    'Keyboard focus did not reach the collapsed Recent Party invoices control',
  );
  for (const label of ['Item 1', 'Packs 1', 'Qty 1', 'Rate 1']) {
    await press('Tab');
    await expectActive(label);
  }
  await press('Enter');
  await expectActive('Item 2');
  await click(await field('Item 2'));
  await press('n', 'Alt');
  await expectActive('Item name');
  assert.equal(await value('Item name'), '');
  await press('Escape');
  await expectActive('Item 2');
  const itemName = 'Synthetic Quick Item — सामान';
  await replace(`  ${itemName}  `);
  await press('Enter');
  await expectActive('Item name');
  assert.equal(await value('Item name'), itemName);
  await fill('Unit', 'kg');
  await press('Escape');
  await click(await button('Discard'));
  await expectActive('Item 2');
  assert.equal(await value('Item 2'), `  ${itemName}  `);
  await press('n', 'Alt');
  await expectActive('Item name');
  assert.equal(await value('Item name'), itemName);
  assert.equal(await value('Unit'), 'pcs');
  assert.equal(await value('Sale rate (₹)'), '0.00');
  await fill('Sale rate (₹)', '-1');
  await click(await button('Create Item'));
  await until(
    () => execute(() => !!document.querySelector('[role="alert"]')),
    'Quick-create invalid rate was not refused',
  );
  assert.equal(await value('Item name'), itemName);
  assert.equal((await native('bootstrap')).items.length, before.items.length);
  await fill('Sale rate (₹)', '7.77');
  await screenshot('quick-item-row-two-prefill-native');
  await click(await button('Create Item'));
  await closed();
  await expectActive('Packs 2');
  assert.equal(await value('Qty 2'), '7');
  assert.equal(await value('Rate 2'), '7.77');
  assert.equal(await value('Rate 1'), '9.99');
  assert.equal(await value('Rate 3'), '6.01');
  assert.equal(await value('Packs 1'), '2');
  assert.equal(await value('Packs 3'), '3');
  await until(async () => {
    const d = (await native('bootstrap')).draft;
    return (
      d?.editorState?.lines.map((row) => row.rate).join('|') ===
      '9.99|7.77|6.01'
    );
  }, 'Created Item was not committed to the same working draft');
  state = await native('bootstrap');
  const item = state.items.find((row) => row.name === itemName);
  assert.ok(item);
  assert.equal(state.items.length, before.items.length + 1);
  const draft = state.draft;
  assert.equal(draft.idempotencyKey, originalKey);
  assert.equal(draft.partyId, party.id);
  assert.deepEqual(
    draft.lines.map((row) => row.itemId),
    [existingItem.id, item.id, existingItem.id],
  );
  await native('plugin:window|close', { label: 'main' });
  const closeExit = await keepDraftAndWaitForCleanExit(
    'Quick create working draft',
  );
  await stop();
  await start();
  await click(await button('Resume draft'));
  await expectActive('Party');
  assert.deepEqual((await native('bootstrap')).draft, draft);
  // Close the search before Tab so a visible match cannot accept/focus Item 1.
  await press('Escape');
  await press('Tab');
  await expectActive('Bill date');
  await until(
    async () => (await value('Party')) === partyName,
    'Restored quick-create Party name changed',
  );
  assert.deepEqual((await native('bootstrap')).draft, draft);
  assert.equal(await value('Item 2'), itemName);
  assert.equal(await value('Rate 1'), '9.99');
  assert.equal(await value('Rate 3'), '6.01');
  await press('F8');
  await until(
    () =>
      execute(() => !!document.querySelector('[data-testid="invoice-print"]')),
    'Quick-create restored invoice did not save',
  );
  state = await native('bootstrap');
  assert.equal(state.draft, null);
  assert.equal(state.invoices.length, before.invoices.length + 1);
  const saved = await native('get_invoice', {
    id: state.invoices.find((row) => row.partyName === partyName).id,
  });
  assert.equal(saved.totalPaise, '75099');
  assert.equal(saved.receivedPaise, '1000');
  assert.equal(saved.balancePaise, '74099');
  assert.deepEqual(
    saved.lines.map((row) => row.finalQty),
    ['50', '7', '33'],
  );
  assert.equal(saved.partyId, party.id);
  for (const invoice of oldInvoices)
    assert.deepEqual(await native('get_invoice', { id: invoice.id }), invoice);
  const pdfs = [];
  for (const paper of ['A5'])
    pdfs.push(await pdf(saved, paper, 'quick-create'));
  return {
    partyId: party.id,
    itemId: item.id,
    partyName,
    itemName,
    blankSeparateCreate: true,
    liveQueryPrefilled: true,
    duplicateRefused: true,
    cancellationPreservesSource: true,
    originatingRow: 2,
    packsFocus: true,
    draftKey: originalKey,
    otherRowsUnchanged: true,
    originalInvoicesUnchanged: true,
    invoice: {
      id: saved.id,
      totalPaise: saved.totalPaise,
      receivedPaise: saved.receivedPaise,
      balancePaise: saved.balancePaise,
    },
    closeExit,
    pdfs,
  };
};
