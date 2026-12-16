/** Settings default template, native restart and F9 auto-print on a disposable synthetic profile. */
import assert from 'node:assert/strict';
import { defaultPrintOptions } from '../../apps/desktop/src/features/invoices/printOptions.ts';
import {
  defaultTemplateOnly,
  business,
  partyInput,
  fixtures,
  report,
  sessionOwned,
  application,
  sleep,
  execute,
  until,
  native,
  start,
  stop,
  field,
  button,
  click,
  press,
  fill,
  choose,
  screenshot,
  enterLines,
} from './native-harness.mjs';

export async function defaultTemplateAcceptance() {
  assert.ok(defaultTemplateOnly && sessionOwned && application?.pid);
  const filter = {
    partyId: null,
    fromDate: null,
    toDate: null,
    offset: 0,
    limit: 100,
  };
  const before = await native('bootstrap');
  assert.equal(before.invoices.length, 0);
  assert.equal(before.draft, null);
  assert.equal(before.parties.length, 1);
  assert.equal(before.items.length, 40);
  assert.equal(before.parties[0].outstandingPaise, '0');
  const payments = await native('list_payments', { filter });
  assert.equal(payments.totalRows, 0);
  assert.equal(payments.activeTotalPaise, '0');
  assert.deepEqual(payments.rows, []);
  const openings = await native('list_opening_receivables', { partyId: null });
  assert.deepEqual(openings, []);
  const original = await native('get_preferences');
  assert.equal(original.printOptions?.defaultTemplate ?? 'classic', 'classic');
  const expected = {
    ...original,
    // Missing options materialize as the existing GUI A5 defaults, including
    // its fixed Qty/Final Qty policy. No other stored preference may change.
    printOptions: {
      ...defaultPrintOptions,
      ...original.printOptions,
      qty: false,
      finalQty: true,
      defaultTemplate: 'compact-wholesale-a5',
    },
  };
  async function settings() {
    await click(await button('Settings'));
    const link = await until(
      () =>
        execute(() =>
          document.querySelector('a[aria-label="Invoice Settings"]'),
        ),
      'Accessible Invoice Settings link is missing',
    );
    await click(link);
    const select = await field('Default print template');
    await execute((node) => node.scrollIntoView({ block: 'center' }), select);
    assert.equal(await execute((node) => node.tagName, select), 'SELECT');
    return select;
  }
  async function unchangedFinance() {
    assert.deepEqual(await native('list_payments', { filter }), payments);
    assert.deepEqual(
      await native('list_opening_receivables', { partyId: null }),
      openings,
    );
  }
  try {
    const select = await settings();
    assert.equal(await execute((node) => node.value, select), 'classic');
    assert.equal(
      await execute((node) => node.selectedOptions[0].text, select),
      'Classic',
    );
    await choose('Default print template', 'compact-wholesale-a5');
    // Changing the dropdown alone must not persist anything.
    assert.deepEqual(await native('get_preferences'), original);
    const save = await button('Save print settings');
    await execute((node) => node.scrollIntoView({ block: 'center' }), save);
    await click(save);
    await until(
      () =>
        execute(() =>
          [...document.querySelectorAll('[role="status"]')].some(
            (node) => node.textContent === 'A5 print settings saved.',
          ),
        ),
      'GUI did not confirm saved A5 print settings',
    );
    assert.deepEqual(await native('get_preferences'), expected);
    assert.deepEqual(await native('bootstrap'), before);
    await unchangedFinance();
    await screenshot('default-template-saved-native');

    const oldPid = application.pid;
    await stop();
    await start(); // Same explicit --synthetic-profile; no installed-profile activation.
    assert.ok(sessionOwned && application?.pid);
    assert.notEqual(application.pid, oldPid);
    report.defaultTemplateCoverage.restart = {
      previousPid: oldPid,
      restartedPid: application.pid,
      syntheticProfile: process.env.XL_WINDOWS_PROFILE_DIR,
    };
    assert.deepEqual(await native('get_preferences'), expected);
    assert.deepEqual(await native('bootstrap'), before);
    await unchangedFinance();
    const restartedSelect = await settings();
    assert.equal(
      await execute((node) => node.value, restartedSelect),
      'compact-wholesale-a5',
    );
    assert.equal(
      await execute((node) => node.selectedOptions[0].text, restartedSelect),
      'Compact Wholesale A5',
    );
    await screenshot('default-template-restarted-native');

    // Focus the navigation control with a real click, then use the existing
    // W3C keyboard helper for the fictional Party, Item, quantity and rate.
    const sale = await button('+ New Sale');
    await click(sale);
    await until(
      () =>
        execute(() => !!document.querySelector('input[aria-label="Party"]')),
      'New Sale editor unavailable after Settings',
    );
    await enterLines(1, true);
    await fill('Received now (₹)', '0.00');
    const preSave = await native('bootstrap');
    assert.equal(preSave.invoices.length, 0);
    await unchangedFinance();
    assert.equal(
      await execute(
        () => !!document.querySelector('[role="dialog"], .dialog-overlay'),
      ),
      false,
    );
    // Keep interception installed until this owned WebView is destroyed, even
    // on failure/timeout: a delayed auto-print must never reach a real printer.
    assert.equal(
      await execute(() => {
        if (window.__XL_DEFAULT_TEMPLATE_PRINT_SPY__) return false;
        const spy = { calls: [] };
        spy.print = () => {
          const documents = [
            ...document.querySelectorAll('[data-testid="invoice-print"]'),
          ];
          spy.calls.push({
            at: new Date().toISOString(),
            documentCount: documents.length,
            className: documents[0]?.className ?? null,
            text: documents[0]?.textContent ?? null,
            totals: [
              ...(documents[0]?.querySelectorAll('.print-totals dd') ?? []),
            ].map((node) => node.textContent),
          });
        };
        window.__XL_DEFAULT_TEMPLATE_PRINT_SPY__ = spy;
        window.print = spy.print;
        return window.print === spy.print && spy.calls.length === 0;
      }),
      true,
      'Native window.print spy must be installed before F9',
    );
    await press('F9');
    await until(
      () =>
        execute(
          () => window.__XL_DEFAULT_TEMPLATE_PRINT_SPY__.calls.length > 0,
        ),
      'Keyboard F9 did not invoke window.print in the native WebView2',
      15_000,
    );
    await sleep(report.defaultTemplateCoverage.observationMilliseconds);
    const captured = await execute(() => ({
      installed:
        window.print === window.__XL_DEFAULT_TEMPLATE_PRINT_SPY__.print,
      calls: window.__XL_DEFAULT_TEMPLATE_PRINT_SPY__.calls,
    }));
    // Retain call-time evidence even if a later template/amount assertion fails.
    report.defaultTemplateCoverage.printCapture = captured;
    assert.equal(captured.installed, true);
    assert.equal(
      captured.calls.length,
      1,
      'One real W3C F9 must invoke window.print exactly once',
    );
    const printed = captured.calls[0];
    assert.equal(printed.documentCount, 1);
    assert.ok(printed.className.split(/\s+/).includes('paper-a5'));
    assert.ok(
      printed.className.split(/\s+/).includes('print-compact-wholesale'),
    );
    const after = await native('bootstrap');
    assert.equal(after.invoices.length, 1, 'F9 must save exactly one invoice');
    assert.equal(after.draft, null);
    assert.deepEqual(after.business, before.business);
    assert.deepEqual(after.items, before.items);
    assert.deepEqual(after.parties, [
      { ...before.parties[0], outstandingPaise: '10500' },
    ]);
    const saved = await native('get_invoice', { id: after.invoices[0].id });
    assert.equal(saved.status, 'ISSUED');
    assert.equal(saved.partyName, partyInput.name);
    assert.equal(saved.partyId, before.parties[0].id);
    assert.equal(saved.business.name, business.name);
    assert.equal(saved.lines.length, 1);
    assert.equal(saved.lines[0].itemName, fixtures[0].name);
    assert.equal(saved.lines[0].finalQty, '25');
    assert.equal(saved.lines[0].ratePaise, '420');
    assert.equal(saved.lines[0].amountPaise, '10500');
    assert.equal(saved.totalPaise, '10500');
    assert.equal(saved.discountPaise, '0');
    assert.equal(saved.receivedPaise, '0');
    assert.equal(saved.balancePaise, '10500');
    for (const text of [
      saved.invoiceNumber,
      saved.partyName,
      fixtures[0].name,
      '₹105.00',
    ])
      assert.ok(printed.text.includes(text), `Printed DOM is missing ${text}`);
    assert.ok(
      printed.totals.includes('₹105.00'),
      'Captured print totals must match the saved invoice',
    );
    await unchangedFinance();
    assert.deepEqual(await native('get_preferences'), expected);
    const health = await native('health');
    assert.equal(health.schemaVersion, 14);
    assert.equal(health.integrity, 'ok');
    assert.equal(health.foreignKeyViolations, 0);
    await screenshot('default-template-f9-native');
    assert.equal(
      await execute(
        () => window.__XL_DEFAULT_TEMPLATE_PRINT_SPY__.calls.length,
      ),
      1,
    );
    report.invoices.push(saved);
    return {
      originalDefault: 'classic',
      savedDefault: 'compact-wholesale-a5',
      sameSyntheticProfileRestarted: true,
      nativePreferences: expected,
      unrelatedPreferencesPreserved: true,
      noUnexpectedFinanceWrites: true,
      invoiceNumber: saved.invoiceNumber,
      totalPaise: saved.totalPaise,
      windowPrintCalls: captured.calls,
      ...report.defaultTemplateCoverage,
    };
  } finally {
    await stop(); // Existing bounded normal close/owned-process cleanup; destroys spy.
  }
}
