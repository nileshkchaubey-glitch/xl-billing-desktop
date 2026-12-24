/** Actual Windows Tauri/WebView2 acceptance. Test CLI seeds historical fixtures only; no browser bridge or direct SQL. */
import { entryHistoryAcceptance } from './entry-history-acceptance.mjs';
import { masterEditingAcceptance } from './master-editing-acceptance.mjs';
import { printFinalAcceptance } from './print-final-acceptance.mjs';
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { isAbsolute, resolve } from 'node:path';
import { platform } from 'node:os';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  retiredIpcOnly,
  defaultTemplateOnly,
  output,
  key,
  business,
  partyInput,
  fixtures,
  report,
  application,
  command,
  execute,
  until,
  native,
  start,
  stop,
  field,
  button,
  click,
  expectActive,
  press,
  type,
  replace,
  fill,
  screenshot,
  check,
  persistReport,
  newSale,
  enterLines,
  layout,
  pdf,
} from './native-harness.mjs';
import { pageScrollingAndChoices } from './invoice-layout-acceptance.mjs';
import {
  invalidInputKeepsFields,
  draftSurvivesRestart,
  incompleteTextSurvivesRestart,
} from './invoice-input-acceptance.mjs';
import { unicodeCompatibility } from './unicode-acceptance.mjs';
import {
  receiptAndReversal,
  revisionHistoryAndCancellation,
} from './payment-acceptance.mjs';
import {
  cityLookupAndBalance,
  quickCreateFromSearch,
} from './party-lookup-acceptance.mjs';
import {
  customerBackupAndOpening,
  verifiedBackupAndIsolatedRestore,
} from './backup-restore-acceptance.mjs';
import { importedRecordsAcceptance } from './imported-records-acceptance.mjs';
import { defaultTemplateAcceptance } from './default-template-acceptance.mjs';

try {
  await mkdir(output, { recursive: true });
  assert.equal(
    platform(),
    'win32',
    'This suite requires actual Windows; Linux Chromium cannot verify Windows desktop acceptance',
  );
  assert.equal(
    process.env.XL_WINDOWS_ACCEPTANCE_SYNTHETIC,
    '1',
    'Set XL_WINDOWS_ACCEPTANCE_SYNTHETIC=1 only for a new disposable test profile',
  );
  assert.ok(
    process.env.TAURI_APPLICATION,
    'TAURI_APPLICATION must point to the embedded Tauri Windows executable',
  );
  report.environment.application = {
    path: resolve(process.env.TAURI_APPLICATION),
    sha256: createHash('sha256')
      .update(await readFile(process.env.TAURI_APPLICATION))
      .digest('hex'),
  };
  if (process.env.XL_NATIVE_A5_LONG_ONLY === '1') {
    assert.equal(process.env.XL_NATIVE_PRINT_FINAL_ONLY, '1');
    assert.equal(process.env.XL_NATIVE_PRINT_A5_ONLY, '1');
  }
  if (defaultTemplateOnly) {
    for (const flag of [
      'XL_NATIVE_MIGRATION_ONLY',
      'XL_NATIVE_RETIRED_IPC_ONLY',
      'XL_NATIVE_WORKSPACE_TOOLS_ONLY',
      'XL_NATIVE_PHASE1C_ONLY',
      'XL_NATIVE_INVOICE_LAYOUT_ONLY',
      'XL_NATIVE_KEYBOARD_SAVE_ONLY',
      'XL_NATIVE_ENTRY_HISTORY_ONLY',
      'XL_NATIVE_MASTER_EDITING_ONLY',
      'XL_NATIVE_PRINT_FINAL_ONLY',
      'XL_NATIVE_PRINT_A5_ONLY',
      'XL_NATIVE_A5_LONG_ONLY',
    ])
      assert.notEqual(
        process.env[flag],
        '1',
        `${flag} conflicts with DefaultTemplateOnly`,
      );
    assert.ok(
      process.env.XL_WINDOWS_PROFILE_DIR &&
        isAbsolute(process.env.XL_WINDOWS_PROFILE_DIR),
      'DefaultTemplateOnly requires the local wrapper and an explicit synthetic profile',
    );
    assert.ok(isAbsolute(process.env.TAURI_APPLICATION));
    const identity = JSON.parse(
      await readFile(resolve(output, 'local-run-identity.json'), 'utf8'),
    );
    assert.equal(identity.defaultTemplateSelection, 'DEFAULT_TEMPLATE_ONLY');
    assert.equal(identity.initializedSchemaVersion, 16);
    assert.match(identity.initialDatabaseSha256, /^[a-f0-9]{64}$/);
    assert.equal(
      identity.applicationSha256,
      report.environment.application.sha256,
    );
    assert.equal(
      resolve(identity.syntheticProfile),
      resolve(process.env.XL_WINDOWS_PROFILE_DIR),
    );
    assert.ok(identity.runId);
    report.defaultTemplateCoverage.runId = identity.runId;
  }
  await start();
  if (process.env.XL_NATIVE_INVOICE_LAYOUT_ONLY === '1' && application?.pid) {
    // Read the owned native window's actual monitor DPI. Do not change the
    // owner's display settings or confuse a resized viewport with OS scaling.
    const dpi = Number(
      execFileSync(
        'pwsh',
        [
          '-NoProfile',
          '-Command',
          `Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public static class XLLayoutDpi { [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr window); }'; $xlWindow = (Get-Process -Id ${application.pid}).MainWindowHandle; [XLLayoutDpi]::GetDpiForWindow($xlWindow)`,
        ],
        { encoding: 'utf8', windowsHide: true, timeout: 15000 },
      ).trim(),
    );
    assert.ok(dpi > 0, 'Owned window monitor DPI must be observable');
    report.environment.nativeWindowDpi = {
      dpi,
      percent: (dpi / 96) * 100,
      settingsChanged: false,
    };
  }
  const ready = await check(
    'Windows desktop GUI and native IPC boot with a fresh synthetic-only profile',
    async () => {
      const health = await native('health');
      assert.equal(health.integrity, 'ok');
      assert.equal(health.foreignKeyViolations, 0);
      assert.equal(health.schemaVersion, 16);
      const state = await native('bootstrap');
      assert.equal(
        state.business,
        null,
        'Never run this destructive-fixture suite against an existing owner profile',
      );
      for (const name of ['parties', 'items', 'invoices'])
        assert.equal(state[name].length, 0);
      assert.equal(state.draft, null);
      if (defaultTemplateOnly) {
        const preferences = await native('get_preferences');
        assert.equal(
          preferences.printOptions?.defaultTemplate ?? 'classic',
          'classic',
        );
        report.defaultTemplateCoverage.initialNativePreferences = preferences;
      }
      report.environment.database = health;
      await screenshot('first-run-native');
      await fill('Business name', business.name);
      await fill('Business address', business.address);
      await fill('Business phone', business.phone);
      await click(await button('Save business & start'));
      await until(
        () =>
          execute(() => !!document.querySelector('input[aria-label="Party"]')),
        'Business setup did not open editor',
      );
      if (retiredIpcOnly) return { nativeHealth: health, seededMasterCount: 0 };
      const party = await native('create_party', { input: partyInput });
      const items = [];
      for (const row of fixtures)
        items.push(
          await native('create_item', {
            input: {
              name: row.name,
              unit: row.unit,
              saleRatePaise: String(Math.round(Number(row.rate) * 100)),
              qtyPrecision: row.precision,
              brand: 'Synthetic QA',
              packing: 'Fictional test only',
            },
          }),
        );
      assert.ok(party.id);
      assert.equal(items.length, 40);
      await command('POST', '/refresh', {});
      await until(
        () =>
          execute(() => !!document.querySelector('input[aria-label="Party"]')),
        'Master fixture reload failed',
      );
      assert.equal((await native('bootstrap')).items.length, 40);
      return { nativeHealth: health, seededMasterCount: 40 };
    },
  );
  if (!ready)
    throw new Error(
      'Native first-run precondition failed; existing profiles are never reset',
    );
  if (defaultTemplateOnly)
    await check(
      'Default A5 template: GUI save, native restart and keyboard F9 interception',
      defaultTemplateAcceptance,
    );
  if (process.env.XL_NATIVE_MASTER_EDITING_ONLY === '1')
    await check(
      'Native master editing: stable identities, immutable history and restart',
      () =>
        masterEditingAcceptance({
          native,
          execute,
          until,
          click,
          button,
          fill,
          screenshot,
          start,
          stop,
        }),
    );
  if (process.env.XL_NATIVE_ENTRY_HISTORY_ONLY === '1')
    await check(
      'Native Party invoice and Item rate history, keyboard selection and restart',
      () =>
        entryHistoryAcceptance({
          native,
          execute,
          until,
          click,
          button,
          fill,
          field,
          press,
          type,
          screenshot,
          start,
          stop,
        }),
    );
  if (process.env.XL_NATIVE_PRINT_FINAL_ONLY === '1')
    await printFinalAcceptance({
      check,
      native,
      execute,
      until,
      click,
      button,
      fill,
      press,
      type,
      screenshot,
      start,
      stop,
      newSale,
      enterLines: (count) => enterLines(count, true),
      expectActive,
      replace,
      pdf,
      output,
    });
  for (const count of retiredIpcOnly ||
  process.env.XL_NATIVE_PHASE1C_ONLY === '1'
    ? []
    : [1, 5, 40]) {
    let saved;
    await check(
      `Keyboard-only ${count}-item invoice: focus, Packs × Qty, save and duplicate-save protection`,
      async () => {
        if (
          count !== 1 &&
          !(await execute(
            () => !!document.querySelector('input[aria-label="Party"]'),
          ))
        )
          await newSale();
        const before = await native('bootstrap');
        const entryMilliseconds = await enterLines(count);
        const viewports = [];
        for (const size of [
          { width: 1366, height: 768 },
          { width: 1920, height: 1080 },
        ])
          viewports.push(await layout(count, size.width, size.height));
        await command('POST', '/window/rect', { width: 1366, height: 768 });
        const saveStarted = Date.now();
        await command('POST', '/actions', {
          actions: [
            {
              type: 'key',
              id: 'invoice-keyboard',
              actions: [
                { type: 'keyDown', value: key.F8 },
                { type: 'keyUp', value: key.F8 },
                { type: 'keyDown', value: key.F8 },
                { type: 'keyUp', value: key.F8 },
              ],
            },
          ],
        });
        await until(
          () =>
            execute(
              () => !!document.querySelector('[data-testid="invoice-print"]'),
            ),
          'F8 did not save invoice',
        );
        const state = await native('bootstrap');
        assert.equal(
          state.invoices.length,
          before.invoices.length + 1,
          'Repeated F8 must create exactly one invoice',
        );
        assert.equal(
          state.draft,
          null,
          'Atomic save must clear its working draft',
        );
        const newSummary = state.invoices.find(
          (row) => !before.invoices.some((old) => old.id === row.id),
        );
        saved = await native('get_invoice', { id: newSummary.id });
        assert.equal(saved.lines.length, count);
        assert.equal(
          saved.totalPaise,
          count === 1 ? '10500' : count === 5 ? '100000' : '800000',
        );
        assert.equal(saved.receivedPaise, '5000');
        assert.equal(
          saved.balancePaise,
          (BigInt(saved.totalPaise) - 5000n).toString(),
        );
        assert.equal(saved.partyName, partyInput.name);
        assert.equal(saved.business.name, business.name);
        saved.lines.forEach((row, index) => {
          assert.equal(row.itemName, fixtures[index].name);
          assert.equal(row.unit, fixtures[index].unit);
          assert.equal(row.finalQty, fixtures[index].finalQty);
          assert.equal(row.amountPaise, fixtures[index].amountPaise);
        });
        const timing = {
          lineCount: count,
          entryMilliseconds,
          saveMilliseconds: Date.now() - saveStarted,
          note: 'Real W3C keyboard and round-trip focus assertions; automation duration is not a human typing benchmark',
        };
        report.invoices.push(saved);
        return { timing, viewports, invoiceNumber: saved.invoiceNumber };
      },
    );
    // In the focused default-template mode check() records these as SKIP.
    // Do not run failed-invoice cleanup (native writes/restarts) for a skipped case.
    if (saved || defaultTemplateOnly)
      for (const paper of ['A5'])
        await check(
          `Windows WebView2 ${count}-item ${paper} print preview and PDF output`,
          () => pdf(saved, paper),
        );
    else {
      await native('clear_draft');
      await stop();
      await start();
      // Normal close may flush the still-dirty editor after clear_draft.
      // Discard that failed case's recovered draft through the real UI.
      const discard = await execute(() =>
        [...document.querySelectorAll('[role="dialog"] button')].find(
          (node) => node.textContent.trim() === 'Discard saved draft',
        ),
      );
      if (discard) await click(discard);
      await until(
        () =>
          execute(
            () => !document.querySelector('[role="dialog"], .dialog-overlay'),
          ),
        'Failed invoice cleanup left a dialog blocking normal focus',
      );
      assert.equal(
        (await native('bootstrap')).draft,
        null,
        'Failed invoice cleanup must leave no working draft',
      );
      await newSale();
    }
  }
  await check(
    'Saved invoices survive full native application restart with identical snapshots',
    async () => {
      const before = await native('bootstrap');
      assert.equal(before.invoices.length, 3);
      assert.equal(before.draft, null);
      await stop();
      await start();
      const after = await native('bootstrap');
      assert.deepEqual(after.invoices, before.invoices);
      for (const expected of report.invoices)
        assert.deepEqual(
          await native('get_invoice', { id: expected.id }),
          expected,
        );
      await screenshot('saved-restart-native');
      return { persistedInvoices: after.invoices.length };
    },
  );
  await check(
    'Native 1/6/8/15/40-row page scrolling and unclipped choices in STANDARD and DETAILS',
    pageScrollingAndChoices,
  );
  await check(
    'Invalid Packs, Qty, date and overpayment retain fields and never create invoices',
    invalidInputKeepsFields,
  );
  const draftClosePassed = await check(
    'Unsaved invoice draft survives native close/restart and restores focus and values',
    draftSurvivesRestart,
  );
  if (!draftClosePassed)
    throw new Error(
      'Native draft close/restart failed; stopping dependent checks',
    );
  const incompleteClosePassed = await check(
    'Incomplete date and money text survives native draft close/restart without creating a sale',
    incompleteTextSurvivesRestart,
  );
  if (!incompleteClosePassed)
    throw new Error(
      'Incomplete native draft recovery failed; stopping dependent checks',
    );
  await check(
    'Isolated Unicode compatibility: native masters, GUI entry, saved snapshots and print text',
    unicodeCompatibility,
  );
  await check(
    'Phase 1B native GUI multi-invoice receipt, audited reversal and restart reconciliation',
    receiptAndReversal,
  );
  await check(
    'Phase 1B native GUI unpaid revision, immutable history, cancellation and reports',
    revisionHistoryAndCancellation,
  );
  await check(
    'Issue 7 native City create/edit, keyboard Name/City lookup, authoritative receipt/reversal balance and draft restart',
    cityLookupAndBalance,
  );
  await check(
    'Issue 3 native quick-create search prefill, originating row, cancellation, draft restart and exact invoice',
    quickCreateFromSearch,
  );
  await check(
    'Customer backup and manual opening: native pickers, allocations, reversal, in-app switch and restart',
    customerBackupAndOpening,
  );
  await check(
    'Phase 1C native verified online backup and isolated restore with manifest and unchanged live profile',
    verifiedBackupAndIsolatedRestore,
  );
  await check(
    retiredIpcOnly
      ? 'Retired legacy JSON import IPC is absent from the production-feature QA binary'
      : 'Native supported imported records, unified Sales and Payments, reversal, restart and schema-16 recovery',
    importedRecordsAcceptance,
  );
} catch (error) {
  report.checks.push({
    name: 'Acceptance execution prerequisites',
    status: 'FAIL',
    error: error.stack ?? String(error),
  });
  console.error(error.stack ?? error);
} finally {
  if (
    process.env.XL_NATIVE_PRINT_CASE_MATCH &&
    !report.checks.some(
      (entry) =>
        entry.name.includes(process.env.XL_NATIVE_PRINT_CASE_MATCH) &&
        entry.name.startsWith('Final print:') &&
        entry.status !== 'SKIP',
    )
  ) {
    report.checks.push({
      name: 'Selected independent print case was attempted',
      status: 'FAIL',
      error: 'The requested imported-document print check did not execute',
    });
  }
  try {
    await stop();
  } catch (error) {
    report.checks.push({
      name: 'Native test process cleanup',
      status: 'FAIL',
      error: error.stack ?? String(error),
    });
  }
  report.finishedAt = new Date().toISOString();
  report.summary = Object.fromEntries(
    ['PASS', 'FAIL', 'BLOCKED', 'SKIP'].map((status) => [
      status,
      report.checks.filter((entry) => entry.status === status).length,
    ]),
  );
  await mkdir(output, { recursive: true });
  await persistReport();
  console.log(JSON.stringify(report.summary));
  if (report.summary.FAIL || report.summary.BLOCKED) process.exitCode = 1;
}
