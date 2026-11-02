/** Focused Windows WebView2 / real Tauri IPC; only a fresh harness-owned profile. */
import assert from 'node:assert/strict';

export async function entryHistoryAcceptance({
  native,
  execute,
  until,
  click,
  button,
  fill,
  field,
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
  await click(await field('Qty 2'));
  await press('Tab');
  await until(
    () =>
      execute(
        () =>
          document.querySelectorAll('.rate-history-popup tbody tr').length ===
          5,
      ),
    'Rate focus through Tab did not automatically open five prices',
  );
  assert.deepEqual(
    await execute(() => ({
      focus: document.activeElement?.getAttribute('aria-label'),
      modal: document
        .querySelector('.rate-history-popup')
        ?.getAttribute('aria-modal'),
      forbidden: [...document.querySelectorAll('.line-table td')].some((node) =>
        /History|Parcels|per pack|Last Party rate/.test(node.innerText),
      ),
    })),
    { focus: 'Rate 2', modal: 'false', forbidden: false },
  );
  await fill('Rate 2', '88.88');
  await screenshot('native-entry-rate-history');
  await click(
    await button(
      `Use ₹123.45 from ${rates[0].invoiceNumber}, line ${rates[0].position + 1}`,
    ),
  );
  assert.equal(
    await execute(() => document.querySelector('[aria-label="Rate 2"]').value),
    '123.45',
  );
  assert.equal(
    await execute(() => document.querySelector('[aria-label="Rate 1"]').value),
    '4.20',
  );
  assert.equal(
    await execute(() => document.activeElement?.getAttribute('aria-label')),
    'Rate 2',
  );
  assert.equal(
    await execute(() => !!document.querySelector('.rate-history-popup')),
    false,
  );
  await click(await field('Qty 2'));
  await press('Tab');
  await until(
    () => execute(() => !!document.querySelector('.rate-history-popup')),
    'Prices did not reopen on refocus',
  );
  await press('Escape');
  assert.equal(
    await execute(() => !!document.querySelector('.rate-history-popup')),
    false,
  );
  assert.equal(
    await execute(() => document.activeElement?.getAttribute('aria-label')),
    'Rate 2',
  );
  await press('ArrowDown', 'Alt');
  await press('Tab');
  assert.ok(
    (
      await execute(() => document.activeElement?.getAttribute('aria-label'))
    ).startsWith('Use ₹'),
  );
  assert.equal(
    await execute(() => !!document.querySelector('.rate-history-popup')),
    true,
  );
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
  await click(await field('Qty 2'));
  await press('Tab');
  await until(
    () => execute(() => !!document.querySelector('.rate-history-popup')),
    'Prices did not reopen before Tab exit',
  );
  await press('Tab');
  assert.equal(
    await execute(() => document.activeElement?.getAttribute('aria-label')),
    'Remove row 2',
  );
  assert.equal(
    await execute(() => !!document.querySelector('.rate-history-popup')),
    false,
  );
  await press('Tab', 'Shift');
  await until(
    () => execute(() => !!document.querySelector('.rate-history-popup')),
    'Shift+Tab did not return to Rate',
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

  // Save shortcuts must remain active while the automatic non-modal prices are
  // visible. System printing is replaced only in this owned test renderer;
  // physical printer/dialog acceptance remains an owner hardware checkpoint.
  await click(await field('Qty 2'));
  await press('Tab');
  await until(
    () => execute(() => !!document.querySelector('.rate-history-popup')),
    'Prices missing before F8',
  );
  await press('F8');
  await until(
    () =>
      execute(() => !!document.querySelector('[data-testid="invoice-print"]')),
    'F8 did not save with prices open',
  );
  const afterF8 = await native('bootstrap');
  assert.equal(afterF8.invoices.length, 9);
  assert.equal(afterF8.draft, null);
  const savedF8 = afterF8.invoices.find(
    (row) => !beforeRestart.invoices.some((old) => old.id === row.id),
  );
  assert.ok(savedF8);
  const f8Detail = await native('get_invoice', { id: savedF8.id });
  assert.deepEqual(
    f8Detail.lines.map((line) => line.ratePaise),
    ['420', '12345'],
  );
  assert.equal(f8Detail.totalPaise, '12765');
  await screenshot('native-rate-focus-f8-saved');

  await native('save_draft', {
    input: { ...draft, idempotencyKey: 'history-f9-draft' },
  });
  await stop();
  await start();
  await click(await button('Resume draft'));
  await click(await field('Qty 2'));
  await press('Tab');
  await until(
    () => execute(() => !!document.querySelector('.rate-history-popup')),
    'Prices missing before F9',
  );
  await execute(() => {
    window.__xlRateFocusPrintCalls = 0;
    window.print = () => {
      window.__xlRateFocusPrintCalls++;
    };
  });
  await press('F9');
  await until(
    () =>
      execute(
        () =>
          !!document.querySelector('[data-testid="invoice-print"]') &&
          window.__xlRateFocusPrintCalls === 1,
      ),
    'F9 did not save and request print with prices open',
  );
  const afterF9 = await native('bootstrap');
  assert.equal(afterF9.invoices.length, 10);
  assert.equal(afterF9.draft, null);
  const savedF9 = afterF9.invoices.find(
    (row) => !afterF8.invoices.some((old) => old.id === row.id),
  );
  assert.ok(savedF9);
  assert.equal(
    (await native('get_invoice', { id: savedF9.id })).totalPaise,
    '840',
  );
  const originalIds = new Set(beforeRestart.invoices.map((row) => row.id));
  assert.deepEqual(
    afterF9.invoices.filter((row) => originalIds.has(row.id)),
    beforeRestart.invoices,
  );
  await stop();
  await start();
  assert.deepEqual((await native('bootstrap')).invoices, afterF9.invoices);
  assert.deepEqual(await native('get_invoice', { id: savedF8.id }), f8Detail);
  assert.equal(
    (await native('get_invoice', { id: savedF9.id })).totalPaise,
    '840',
  );
  await click(await button('Sales'));
  await click(await button(savedF9.invoiceNumber));
  await until(
    () =>
      execute(() => !!document.querySelector('[data-testid="invoice-print"]')),
    'Saved F9 invoice could not be reopened after restart',
  );
  await screenshot('native-rate-focus-saved-after-restart');

  // Leave a clearly synthetic six-row draft for owner review in this newly
  // created profile. No previously used manual profile is reset or overwritten.
  await native('save_draft', {
    input: {
      ...draft,
      idempotencyKey: 'owner-rate-focus-review-draft',
      lines: Array.from({ length: 6 }, () => ({
        ...input.lines[0],
        packs: '2',
        qty: '25',
        ratePaise: '420',
      })),
    },
  });
  assert.equal((await native('bootstrap')).draft.lines.length, 6);
  await stop();
  await start();
  await click(await button('Resume draft'));
  await click(await field('Qty 2'));
  await press('Tab');
  await until(
    () =>
      execute(
        () =>
          document.querySelectorAll('.rate-history-popup tbody tr').length ===
          5,
      ),
    'Owner review draft did not reopen with five prices',
  );
  assert.equal(
    await execute(
      () => document.querySelectorAll('.line-table tbody tr').length,
    ),
    6,
  );
  await screenshot('native-owner-review-rate-focus');
  return {
    invoiceCount: 10,
    historyRows: 5,
    rateOccurrences: 5,
    cancelledExcludedFromRates: true,
    automaticRate: '12345',
    manualOverride: '88.88',
    explicitUse: '12345',
    otherRowUnchanged: true,
    keyboardShortcut: 'Alt+Down',
    automaticOpenFromTab: true,
    retainsRateFocus: true,
    mouseAndKeyboardUse: true,
    escapeAndOutsideDismissal: true,
    compactHelpersRemoved: true,
    f8SavedInvoice: savedF8.id,
    f9SavedInvoice: savedF9.id,
    f9PrintRequest:
      'One renderer print call; system dialog/physical output not tested',
    savedInvoicesSurviveRestart: true,
    ownerReviewDraftRows: 6,
    restart: true,
    invoiceHistoryUnchanged: true,
  };
}
