/** Focused Windows WebView2 / real Tauri IPC; only a fresh harness-owned profile. */
import assert from 'node:assert/strict';

export async function entryHistoryAcceptance({
  native,
  execute,
  until,
  click,
  button,
  fill,
  press,
  screenshot,
  start,
  stop,
}) {
  assert.ok(
    process.env.XL_WINDOWS_PROFILE_DIR,
    'Never open the installed default profile',
  );
  const state = await native('bootstrap');
  assert.equal(state.invoices.length, 0);
  const party = state.parties[0],
    item = state.items[0];
  const input = {
    idempotencyKey: '',
    partyId: party.id,
    invoiceDate: '2026-10-01',
    dueDate: null,
    notes: 'Synthetic history acceptance only',
    lines: [{ itemId: item.id, packs: '', qty: '1', ratePaise: '12345' }],
    discount: { kind: 'AMOUNT', value: '0' },
    receivedPaise: '0',
    paymentMethod: 'Cash',
  };
  for (let day = 1; day <= 8; day++) {
    const invoice = await native('create_invoice', {
      input: {
        ...input,
        idempotencyKey: `history-${day}`,
        invoiceDate: `2026-10-${String(day).padStart(2, '0')}`,
      },
    });
    if (day >= 7)
      await native('cancel_invoice', {
        input: {
          invoiceId: invoice.id,
          expectedRevision: 1,
          idempotencyKey: `cancel-history-${day}`,
          reason: 'Synthetic cancelled invoice',
        },
      });
  }
  const history = await native('party_invoice_history', { partyId: party.id });
  assert.equal(history.invoices.length, 5);
  assert.equal(history.invoices[0].status, 'CANCELLED');
  assert.equal(history.invoices[0].balancePaise, '0');
  const rates = await native('item_rate_history', {
    partyId: party.id,
    itemId: item.id,
  });
  assert.equal(rates.length, 5);
  assert.ok(rates.every((row) => row.ratePaise === '12345'));
  assert.equal(
    await native('last_rate', { partyId: party.id, itemId: item.id }),
    rates[0].ratePaise,
  );
  const draft = {
    ...input,
    idempotencyKey: 'history-synthetic-draft',
    invoiceDate: '2026-10-15',
    lines: [0, 1].map(() => ({ ...input.lines[0], ratePaise: '420' })),
  };
  await native('save_draft', { input: draft });
  await stop();
  await start();
  await click(await button('Resume draft'));
  await until(
    () =>
      execute(
        () => document.querySelectorAll('.party-history tbody tr').length === 5,
      ),
    'Five recent native invoices did not render',
  );
  await fill('Item 2', item.name);
  await press('Enter');
  await until(
    () =>
      execute(
        () =>
          document.querySelector('[aria-label="Rate 2"]').value === '123.45',
      ),
    'Automatic last Party rate failed',
  );
  await fill('Rate 2', '88.88');
  await press('ArrowDown', 'Alt');
  await until(
    () =>
      execute(
        () =>
          document.querySelectorAll('[role="dialog"] tbody tr').length === 5,
      ),
    'Rate history did not open from keyboard',
  );
  await screenshot('native-entry-rate-history');
  await press('Tab');
  await press('Enter');
  await until(
    () =>
      execute(
        () =>
          !document.querySelector('[role="dialog"]') &&
          document.activeElement?.getAttribute('aria-label') === 'Rate 2',
      ),
    'Use did not restore Rate focus',
  );
  assert.equal(
    await execute(() => document.querySelector('[aria-label="Rate 2"]').value),
    '123.45',
  );
  assert.equal(
    await execute(() => document.querySelector('[aria-label="Rate 1"]').value),
    '4.20',
  );
  await press('Enter');
  // The editor deliberately reveals/focuses the next row in requestAnimationFrame.
  await until(
    () =>
      execute(
        () => document.activeElement?.getAttribute('aria-label') === 'Item 3',
      ),
    'Rate Enter did not focus the next Item',
  );
  await until(
    async () =>
      (await native('bootstrap')).draft?.lines[1]?.ratePaise === '12345',
    'Historical rate was not persisted in the draft',
  );
  await screenshot('native-entry-party-history');
  const beforeRestart = await native('bootstrap');
  await stop();
  await start();
  await click(await button('Resume draft'));
  await until(
    () =>
      execute(
        () =>
          document.querySelector('[aria-label="Rate 2"]')?.value === '123.45',
      ),
    'Rate did not survive restart',
  );
  assert.deepEqual(
    await native('party_invoice_history', { partyId: party.id }),
    history,
  );
  assert.deepEqual(
    await native('item_rate_history', { partyId: party.id, itemId: item.id }),
    rates,
  );
  assert.deepEqual(
    (await native('bootstrap')).invoices,
    beforeRestart.invoices,
  );
  return {
    invoiceCount: 8,
    historyRows: 5,
    rateOccurrences: 5,
    cancelledExcludedFromRates: true,
    automaticRate: '12345',
    manualOverride: '88.88',
    explicitUse: '12345',
    otherRowUnchanged: true,
    keyboardShortcut: 'Alt+Down',
    restart: true,
    invoiceHistoryUnchanged: true,
  };
}
