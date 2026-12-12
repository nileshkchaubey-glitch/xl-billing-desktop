/** Native Windows acceptance scenario: Retired import IPC absence and supported imported records. Uses helpers from native-harness.mjs. */
import { withMigrationBridge } from './native-migration-bridge.mjs';
import assert from 'node:assert/strict';
import {
  mkdir,
  readFile,
  readdir,
  realpath,
  writeFile,
} from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { buildLegacySyntheticBackup } from '../fixtures/legacy-synthetic.ts';
import {
  retiredIpcOnly,
  output,
  report,
  application,
  command,
  execute,
  until,
  native,
  validatedProfile,
  start,
  stop,
  button,
  click,
  fill,
  choose,
  screenshot,
  pdf,
} from './native-harness.mjs';

export const importedRecordsAcceptance = async () => {
  assert.ok(
    application?.pid,
    'Migration acceptance requires an owned native application',
  );
  const originalDirectory = process.env.XL_WINDOWS_PROFILE_DIR;
  assert.ok(
    originalDirectory,
    'Focused migration requires an explicitly isolated profile',
  );
  // The import entry was intentionally retired; verify GUI and live IPC
  // only against a newly built, isolated production-feature QA binary.
  const assertNoImportEntry = async () => {
    assert.equal(
      await execute(
        () =>
          [...document.querySelectorAll('button, a')].some((node) =>
            /^(Import Existing Data|Browse for legacy JSON|Validate and preview import|Import into new profile)$/.test(
              node.textContent.trim(),
            ),
          ) || !!document.querySelector('[aria-label="Legacy import preview"]'),
      ),
      false,
      'Retired legacy JSON import GUI must remain absent',
    );
  };
  await assertNoImportEntry();
  await click(await button('Settings'));
  await assertNoImportEntry();
  const pointerPath = resolve(originalDirectory, 'xl-active-profile.json');
  const readPointer = () =>
    readFile(pointerPath).catch((error) => {
      if (error.code === 'ENOENT') return null;
      throw error;
    });
  const originalPointer = await readPointer();
  const expectedDatabasePath = await validatedProfile(originalDirectory, false);
  const nativeHealth = await native('health');
  assert.equal(
    await realpath(nativeHealth.databasePath),
    await realpath(expectedDatabasePath),
  );
  const retiredImportIpcAbsence = [];
  // Probe input-taking commands first so an old binary fails before the
  // argument-free picker. Never supply a real source or import confirmation.
  for (const name of [
    'preview_legacy_import',
    'import_legacy',
    'select_legacy_backup',
  ]) {
    const result = await execute(async (name) => {
      let timer;
      try {
        return await Promise.race([
          window.__TAURI_INTERNALS__.invoke(name, { input: null }).then(
            () => ({ status: 'resolved' }),
            (error) => ({ status: 'rejected', message: String(error) }),
          ),
          new Promise((_, reject) => {
            timer = setTimeout(
              () => reject(new Error(`Retired IPC ${name} timed out`)),
              3_000,
            );
          }),
        ]);
      } finally {
        clearTimeout(timer);
      }
    }, name);
    assert.equal(
      result.status,
      'rejected',
      `Retired IPC ${name} unexpectedly resolved`,
    );
    assert.equal(
      result.message,
      `Command ${name} not found`,
      `Retired IPC ${name} must be unknown, not fail input validation: ${result.message}`,
    );
    retiredImportIpcAbsence.push({ command: name, ...result });
  }
  report.importedRecordsCoverage.retiredImportIpcAbsence =
    retiredImportIpcAbsence;
  if (retiredIpcOnly) {
    return {
      retiredImportIpcAbsence,
      financeChecks: 'NOT_RUN',
      historicalFinanceEvidence:
        report.importedRecordsCoverage.historicalFinanceEvidence,
    };
  }
  const paymentFilter = {
    partyId: null,
    fromDate: null,
    toDate: null,
    offset: 0,
    limit: 200,
  };
  const original = await native('bootstrap');
  const originalReceipts = await native('list_payments', {
    filter: paymentFilter,
  });
  const sourcePath = resolve(output, 'independent-legacy-synthetic.json');
  const parent = resolve(output, 'native-synthetic-imports');
  await mkdir(parent);
  // Fictional source snapshots, independent of Desktop financial calculation.
  const envelope = JSON.parse(buildLegacySyntheticBackup());
  const replaceCollection = (name, records) => {
    const entry = envelope.payload.records.find((row) => row.key === name);
    assert.ok(entry, `Missing synthetic source collection ${name}`);
    entry.value = JSON.stringify(records);
  };
  replaceCollection('shop4_parties', [
    { id: 'p1', name: 'Synthetic Legacy Customer', openingBal: 2500 },
  ]);
  const sourceInvoice = (id, invoiceNo, total, extra = {}) => ({
    id,
    invoiceNo,
    date: '2026-10-09',
    partyId: 'p1',
    partyName: 'Synthetic Legacy Customer',
    status: 'active',
    subtotal: total,
    discount: 0,
    taxAmt: 0,
    total,
    paid: 0,
    balance: total,
    payments: [],
    items: [
      {
        itemId: 'i1',
        name: 'Synthetic saved Item',
        qty: 1,
        rate: total,
        amt: total,
      },
    ],
    ...extra,
  });
  replaceCollection('shop4_invoices', [
    sourceInvoice('native-old-1', 'LEGACY-ACTIVE-1', 10000, {
      paid: 4000,
      balance: 6000,
      payments: [
        {
          id: 'native-cash-1',
          date: '2026-10-09',
          amt: 3000,
          mode: 'Cash',
          note: 'Synthetic original receipt',
        },
        {
          id: 'native-discount-1',
          date: '2026-10-09',
          amt: 1000,
          mode: 'Discount',
          note: 'Synthetic settlement adjustment',
        },
      ],
      items: [
        {
          itemId: 'missing-source-item',
          name: 'Synthetic saved orphan Item',
          qty: 1,
          rate: 10000,
          amt: 10000,
        },
      ],
    }),
    sourceInvoice('native-old-2', 'LEGACY-ACTIVE-2', 2000),
    sourceInvoice('native-old-cancelled', 'LEGACY-CANCELLED-1', 30, {
      status: 'cancelled',
      cancelledAt: '2026-10-10T12:00:00.000Z',
    }),
  ]);
  const signed = {
    format: envelope.format,
    version: envelope.version,
    createdAt: envelope.createdAt,
    payload: envelope.payload,
  };
  const sourceBytes = JSON.stringify({
    ...signed,
    checksum: {
      algorithm: 'SHA-256',
      value: createHash('sha256')
        .update(JSON.stringify(signed), 'utf8')
        .digest('hex'),
    },
  });
  await writeFile(sourcePath, sourceBytes, {
    encoding: 'utf8',
    flag: 'wx',
  });
  const cutoffDate = new Date(Date.now() + 19_800_000)
    .toISOString()
    .slice(0, 10);
  const bridgePath = process.env.XL_WINDOWS_ACCEPTANCE_BRIDGE;
  const { preview, importedResult, replay } = await withMigrationBridge(
    {
      bridgePath,
      profileDirectory: originalDirectory,
      evidenceDirectory: output,
      expectedDatabasePath,
      syntheticOptIn: process.env.XL_WINDOWS_ACCEPTANCE_SYNTHETIC,
    },
    async (bridge) => {
      const preview = await bridge('preview_legacy_import', {
        input: {
          sourcePath,
          cutoffDate,
          independentOpeningsApproved: true,
        },
      });
      assert.deepEqual(preview.errors, []);
      assert.equal(preview.openingTotalPaise, '250000');
      assert.equal(preview.invoiceOutstandingPaise, '800000');
      assert.equal(preview.sourceTotalPaise, '1200000');
      assert.equal(preview.sourcePaidPaise, '300000');
      assert.equal(preview.settlementDiscountPaise, '100000');
      assert.equal(preview.invoiceCount, 3);
      assert.equal(preview.paymentCount, 1);
      assert.equal(preview.cancelledCount, 1);
      const input = {
        sourcePath,
        cutoffDate,
        sourceSha256: preview.sourceSha256,
        destinationParent: parent,
        confirmation: 'IMPORT INTO NEW PROFILE',
        syntheticOnly: true,
        independentOpeningsApproved: true,
      };
      const importedResult = await bridge('import_legacy', { input });
      assert.equal(
        await realpath(dirname(importedResult.directory)),
        await realpath(parent),
      );
      await validatedProfile(importedResult.directory, true);
      const marker = JSON.parse(
        await readFile(
          resolve(importedResult.directory, 'xl-imported-profile.json'),
          'utf8',
        ),
      );
      assert.equal(marker.sourceSha256, preview.sourceSha256);
      assert.equal(marker.batchId, importedResult.batchId);
      assert.ok(marker.batchId);
      const replay = await bridge('import_legacy', { input });
      assert.deepEqual(
        replay,
        importedResult,
        'Import retry must return the same completed profile',
      );
      return { preview, importedResult, replay };
    },
  );
  report.environment.migrationBridge = {
    path: bridgePath,
    sha256: createHash('sha256')
      .update(await readFile(bridgePath))
      .digest('hex'),
    database: expectedDatabasePath,
    syntheticOnly: true,
    transport: 'test-support CLI JSON lines; no production import IPC',
  };
  const importedDirectory = importedResult.directory;
  assert.deepEqual(
    await readdir(parent),
    [importedDirectory.split(/[\\/]/).at(-1)],
    'Replay must not create a duplicate imported profile',
  );
  assert.deepEqual(
    await native('bootstrap'),
    original,
    'Import must leave original database unchanged',
  );
  assert.deepEqual(
    await native('list_payments', { filter: paymentFilter }),
    originalReceipts,
  );
  assert.deepEqual(
    await readPointer(),
    originalPointer,
    'Test seeding must not select an active profile',
  );
  assert.equal(await readFile(sourcePath, 'utf8'), sourceBytes);
  await screenshot('native-import-entry-absent');
  let importedState;
  let importedReceipts;
  let recoveredDirectory;
  try {
    await stop();
    // Explicit inspection protects the real installed shortcut/app-data folder.
    await start({ profileDirectory: importedDirectory, imported: true });
    const imported = await native('bootstrap');
    assert.equal(imported.parties.length, 1);
    assert.equal(imported.items.length, 1);
    assert.equal(imported.invoices.length, 3);
    const party = imported.parties[0];
    const item = imported.items[0];
    const old = imported.invoices.find(
      (row) => row.invoiceNumber === 'LEGACY-ACTIVE-1',
    );
    assert.ok(old?.imported);
    assert.equal(old.totalPaise, '1000000');
    assert.equal(old.receivedPaise, '300000');
    assert.equal(old.balancePaise, '600000');
    assert.equal(party.outstandingPaise, '1050000');
    const openings = await native('list_opening_receivables', {
      partyId: party.id,
    });
    assert.equal(openings.length, 1);
    assert.equal(openings[0].amountPaise, '250000');
    const historicalReceipts = await native('list_payments', {
      filter: paymentFilter,
    });
    assert.equal(historicalReceipts.totalRows, 1);
    assert.equal(historicalReceipts.activeTotalPaise, '300000');
    assert.equal(historicalReceipts.rows[0].imported, true);
    assert.equal(historicalReceipts.rows[0].allocations[0].invoiceId, old.id);
    const archiveFilter = {
      search: '',
      collection: null,
      offset: 0,
      limit: 200,
    };
    const archive = await native('legacy_archive', {
      filter: archiveFilter,
    });
    assert.equal(archive.totalRows, preview.archiveCount);
    assert.equal(
      archive.rows.filter((row) => row.collection === 'invoices').length,
      3,
    );
    const sourceSnapshots = await Promise.all(
      imported.invoices.map((row) => native('get_invoice', { id: row.id })),
    );
    // Current allocations may change received/balance, never source snapshots.
    const immutable = (invoice) => {
      const snapshot = { ...invoice };
      delete snapshot.receivedPaise;
      delete snapshot.balancePaise;
      return snapshot;
    };
    const assertSourcePreserved = async () => {
      for (const snapshot of sourceSnapshots)
        assert.deepEqual(
          immutable(await native('get_invoice', { id: snapshot.id })),
          immutable(snapshot),
        );
      assert.deepEqual(
        await native('legacy_archive', { filter: archiveFilter }),
        archive,
      );
      assert.deepEqual(
        await native('list_opening_receivables', { partyId: party.id }),
        openings,
      );
      const receipts = await native('list_payments', {
        filter: paymentFilter,
      });
      assert.deepEqual(
        receipts.rows.find((row) => row.id === historicalReceipts.rows[0].id),
        historicalReceipts.rows[0],
      );
    };
    await click(await button('Show navigation'));
    await click(await button('Old Import Records'));
    for (const number of [
      'LEGACY-ACTIVE-1',
      'LEGACY-ACTIVE-2',
      'LEGACY-CANCELLED-1',
    ])
      assert.ok(await button(`View ${number}`));
    await click(await button('View LEGACY-ACTIVE-1'));
    await until(
      () =>
        execute(
          () =>
            document
              .querySelector('[aria-label="Historical source snapshot"]')
              ?.textContent.includes('Synthetic saved orphan Item') &&
            document.body.textContent.includes('Read-only archive'),
        ),
      'Read-only Old Import Records snapshot missing',
    );
    await screenshot('native-old-import-records');
    await click(await button('Close snapshot'));
    await click(await button('Sales'));
    await fill('Search invoices', 'LEGACY-');
    for (const number of [
      'LEGACY-ACTIVE-1',
      'LEGACY-ACTIVE-2',
      'LEGACY-CANCELLED-1',
    ])
      assert.ok(await button(`Open invoice ${number}`));
    await click(await button('Open invoice LEGACY-ACTIVE-1'));
    for (const name of ['Edit Invoice', 'Cancel invoice'])
      assert.equal(
        await execute((node) => node.disabled, await button(name)),
        true,
      );
    assert.equal(
      await execute(() =>
        document
          .querySelector('[data-testid="invoice-print"]')
          ?.textContent.includes('Settlement discount (non-cash)'),
      ),
      true,
    );
    await screenshot('native-imported-invoice-detail');
    await pdf(
      await native('get_invoice', { id: old.id }),
      'A5',
      'imported-history',
      { fixedA5: true },
    );
    await click(await button('Payment-In'));
    await choose('Party', party.id);
    await until(
      () =>
        execute((id) => {
          const identity = [
            ...document.querySelectorAll('.receipt-id-tag'),
          ].find(
            (node) => node.getAttribute('aria-label') === `Receipt ID ${id}`,
          );
          const reverse = [
            ...(identity?.closest('tr')?.querySelectorAll('button') ?? []),
          ].find((node) => node.textContent.trim() === 'Reverse');
          return reverse?.disabled === true;
        }, historicalReceipts.rows[0].id),
      'Imported receipt reversal must be restricted',
    );
    await fill('Receipt amount (₹)', '500.00');
    await fill('Reference', 'Native imported partial');
    await fill('Allocate to LEGACY-ACTIVE-1', '500.00');
    await click(await button('Save receipt'));
    await until(
      async () =>
        (await native('bootstrap')).parties[0].outstandingPaise === '1000000',
      'Native partial receipt did not reduce imported debt',
    );
    const invoice = await native('create_invoice', {
      input: {
        idempotencyKey: 'native-new-3000',
        partyId: party.id,
        invoiceDate: cutoffDate,
        dueDate: null,
        notes: 'Synthetic current Sale after migration',
        lines: [{ itemId: item.id, packs: '', qty: '1', ratePaise: '300000' }],
        discount: { kind: 'AMOUNT', value: '0' },
        receivedPaise: '0',
        paymentMethod: 'Cash',
      },
    });
    assert.equal(
      (await native('bootstrap')).parties[0].outstandingPaise,
      '1300000',
    );
    assert.ok(
      !imported.invoices.some(
        (row) => row.invoiceNumber === invoice.invoiceNumber,
      ),
      'New invoice number collided with source history',
    );
    await command('POST', '/refresh', {});
    await click(await button('Sales'));
    await fill('Search invoices', '');
    assert.ok(await button(`Open invoice ${invoice.invoiceNumber}`));
    assert.ok(await button('Open invoice LEGACY-ACTIVE-1'));
    await screenshot('native-unified-sales');
    await click(await button('Payment-In'));
    await choose('Party', party.id);
    await fill('Receipt amount (₹)', '4000.00');
    await fill('Reference', 'Native imported and current settlement');
    await fill('Allocate to LEGACY-ACTIVE-1', '2500.00');
    await fill(`Allocate to ${invoice.invoiceNumber}`, '1500.00');
    await click(await button('Save receipt'));
    await until(
      async () =>
        (await native('bootstrap')).parties[0].outstandingPaise === '900000',
      'Multi-invoice GUI receipt did not reconcile',
    );
    const mixed = (
      await native('list_payments', { filter: paymentFilter })
    ).rows.find(
      (row) => row.reference === 'Native imported and current settlement',
    );
    assert.ok(mixed);
    assert.equal(mixed.allocations.length, 2);
    await screenshot('native-unified-payments');
    const reverse = await until(
      () =>
        execute((id) => {
          const identity = [
            ...document.querySelectorAll('.receipt-id-tag'),
          ].find(
            (node) => node.getAttribute('aria-label') === `Receipt ID ${id}`,
          );
          return [
            ...(identity?.closest('tr')?.querySelectorAll('button') ?? []),
          ].find(
            (node) => node.textContent.trim() === 'Reverse' && !node.disabled,
          );
        }, mixed.id),
      'New mixed receipt reversal control missing',
    );
    await click(reverse);
    await fill('Reason for reversal', 'Synthetic native unified reversal');
    await click(await button('Reverse receipt'));
    await until(
      async () =>
        (await native('bootstrap')).parties[0].outstandingPaise === '1300000',
      'Audited reversal did not restore invoice balances',
    );
    const reportFilter = {
      partyId: party.id,
      fromDate: null,
      toDate: null,
      asOfDate: '2099-01-01',
      offset: 0,
      limit: 200,
    };
    const sales = await native('financial_report', {
      filter: { ...reportFilter, kind: 'SALES' },
    });
    assert.equal(sales.debitPaise, '1500000');
    assert.equal(sales.totalRows, 3);
    const historicalSales = await native('financial_report', {
      filter: {
        ...reportFilter,
        kind: 'SALES',
        fromDate: '2026-10-09',
        toDate: '2026-10-09',
      },
    });
    assert.equal(historicalSales.debitPaise, '1200000');
    assert.equal(historicalSales.totalRows, 2);
    const receivables = await native('financial_report', {
      filter: { ...reportFilter, kind: 'RECEIVABLES' },
    });
    assert.equal(receivables.balancePaise, '1300000');
    assert.equal(
      receivables.rows.filter((row) => row.kind === 'OPENING').length,
      1,
    );
    assert.equal(
      receivables.rows.find((row) => row.kind === 'OPENING').debitPaise,
      '250000',
    );
    assert.ok(
      !receivables.rows.some((row) => row.reference === 'LEGACY-CANCELLED-1'),
    );
    const statement = await native('financial_report', {
      filter: { ...reportFilter, kind: 'STATEMENT' },
    });
    assert.equal(statement.closingBalancePaise, '1300000');
    assert.equal(
      statement.rows.find((row) => row.kind === 'NON_CASH_DISCOUNT')
        .creditPaise,
      '100000',
    );
    importedState = await native('bootstrap');
    importedReceipts = await native('list_payments', {
      filter: paymentFilter,
    });
    assert.equal(
      importedReceipts.activeTotalPaise,
      '350000',
      'Discount and reversed receipt must not count as active cash',
    );
    assert.equal(
      importedReceipts.rows.find((row) => row.id === mixed.id).status,
      'REVERSED',
    );
    await assertSourcePreserved();
    await stop();
    await start({ profileDirectory: importedDirectory, imported: true });
    assert.deepEqual(
      await native('bootstrap'),
      importedState,
      'Unified records must survive native restart',
    );
    assert.deepEqual(
      await native('list_payments', { filter: paymentFilter }),
      importedReceipts,
    );
    await assertSourcePreserved();
    const backup = await native('create_backup', {
      destinationDirectory: resolve(output, 'native-migrated-backup'),
    });
    assert.equal(backup.manifest.schemaVersion, 11);
    recoveredDirectory = resolve(output, 'native-migrated-recovery');
    await native('restore_backup', {
      backupDirectory: backup.directory,
      destinationDirectory: recoveredDirectory,
      confirmation: 'RESTORE TO NEW TEST PROFILE',
    });
    await stop();
    await start({ profileDirectory: recoveredDirectory, imported: true });
    assert.deepEqual(
      await native('bootstrap'),
      importedState,
      'Isolated native restore must preserve unified financial records',
    );
    assert.deepEqual(
      await native('list_payments', { filter: paymentFilter }),
      importedReceipts,
    );
    await assertSourcePreserved();
    assert.equal(await readFile(sourcePath, 'utf8'), sourceBytes);
  } finally {
    await stop();
    await start();
  }
  assert.deepEqual(
    await native('bootstrap'),
    original,
    'Original explicit synthetic database changed after imported/recovered launches',
  );
  assert.deepEqual(
    await native('list_payments', { filter: paymentFilter }),
    originalReceipts,
  );
  assert.deepEqual(await readPointer(), originalPointer);
  report.limitations.push(
    'Historical JSON is seeded only by the test-support CLI into a separate synthetic folder. Retired wizard/picker/confirmation GUI checks are not applicable. GUI activation and normal installed shortcut: NOT_RUN; imported/restored copies use explicit harness arguments and no activation pointer is written. Profile activation is covered by independent profile tests. Removed production IPC absence is checked through live WebView invoke; this scenario requires a newly built isolated production-feature QA binary.',
  );
  return {
    importedDirectory,
    recoveredDirectory,
    sourceSha256: preview.sourceSha256,
    originalProfileUnchanged: true,
    sourceBytesUnchanged: true,
    importedInvoices: 3,
    historicalCashReceipts: 1,
    initialInvoiceOutstandingPaise: '800000',
    approvedIndependentOpeningPaise: '250000',
    finalOutstandingPaise: '1300000',
    activeCashPaise: '350000',
    nonCashSettlementPaise: '100000',
    guiPartialMultiReceiptAndReversal: true,
    historicalDateSales: true,
    oldImportRecordsReadOnly: true,
    importedSourceSnapshotsUnchanged: true,
    fixtureSeed: 'test-support JSON-lines CLI, syntheticOnly:true',
    replaySameProfile: replay.directory === importedDirectory,
    retiredImportGuiAbsent: true,
    activeProfilePointerUnchanged: true,
    nativeRestartAndRecovery: true,
    backupManifestSchemaVersion: 11,
    guiActivation:
      'NOT_RUN: explicit harness profile launch; independent profile tests cover activation',
    retiredImportIpcAbsence,
    normalInstalledShortcut:
      'NOT_RUN: explicit harness relaunch used; no pointer write',
  };
};
