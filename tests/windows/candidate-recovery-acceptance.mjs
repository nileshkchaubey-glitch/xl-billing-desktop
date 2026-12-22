/** Bounded no-install production-EXE recovery acceptance. Synthetic roots only. */
import assert from 'node:assert/strict';
import {
  copyFile,
  mkdir,
  readFile,
  readdir,
  realpath,
  unlink,
  writeFile,
} from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, join, resolve, toNamespacedPath } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect } from '@playwright/test';

const fileName = 'xl-billing-test-profile.sqlite3';
const fixture =
  'artifacts/installer-lifecycle-20261020-171717/qa-kit/independent-legacy-synthetic.json';
const fixtureHash =
  '4fd4f99210afa0601e7ac8f7c45cdbe4e1d5da5df5d255f4c5928152441a3743';
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const normalized = (path) =>
  resolve(path.replace(/^\\\\\?\\/, '')).toLowerCase();
const immutable = (invoice) =>
  Object.fromEntries(
    Object.entries(invoice).filter(
      ([key]) => !['receivedPaise', 'balancePaise'].includes(key),
    ),
  );

/** Also used for independent assessment of the unchanged captured native report. */
export function recoveryStartupVerdict(report) {
  const status = report.health?.startupBackupStatus ?? '';
  return {
    name: 'Recovery: automatic startup backup in restored workspace',
    status: status.startsWith('Automatic startup backup verified:')
      ? 'PASS'
      : status.startsWith('Automatic startup backup failed:')
        ? 'FAIL'
        : 'BLOCKED',
    evidence: status || 'No completed startup-backup status captured',
  };
}

export async function candidateRecoveryAcceptance({
  output,
  profile,
  database,
  report,
  native,
  capture,
  check,
  launch,
  closeNormally,
  getPage,
}) {
  const page = () => getPage();
  const button = (name) => page().getByRole('button', { name, exact: true });
  // Sidebar page links. New Sale opens in Focus Mode without the sidebar, so
  // press Show navigation first when it is visible.
  const goTo = async (name) => {
    const show = button('Show navigation');
    if (await show.isVisible()) await show.click();
    await page()
      .getByRole('navigation', { name: 'Main navigation', exact: true })
      .getByRole(
        'button',
        typeof name === 'string' ? { name, exact: true } : { name },
      )
      .click();
  };
  const field = (name) =>
    page().getByLabel(
      new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`),
    );
  const paymentFilter = {
    partyId: null,
    fromDate: null,
    toDate: null,
    offset: 0,
    limit: 200,
  };
  const filter = { ...paymentFilter, asOfDate: '2026-10-21' };
  const importedParent = join(output, 'imports');
  const sourcePath = join(output, 'fictional-legacy.json');
  const sourceBytes = await readFile(fixture);
  assert.equal(sha(sourceBytes), fixtureHash);
  await writeFile(sourcePath, sourceBytes, { flag: 'wx' });
  await mkdir(importedParent);
  let importedDirectory,
    importedDatabase,
    restoredDirectory,
    party,
    item,
    original,
    originalHash;
  let historical, saved, draft, finalState, finalPayments, protectedTables;
  let firstBackup, secondBackup, backupFiles;

  async function readOwnedDatabase(path) {
    const canonical = await realpath(path);
    assert.ok(
      normalized(canonical).startsWith(
        `${normalized(await realpath(output))}\\`,
      ),
    );
    const db = new DatabaseSync(toNamespacedPath(canonical), {
      readOnly: true,
    });
    try {
      assert.equal(
        db.prepare('PRAGMA integrity_check').get().integrity_check,
        'ok',
      );
      assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
      const tables = {};
      for (const { name } of db
        .prepare(
          "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
        )
        .all()) {
        const statement = db.prepare(
          `SELECT * FROM "${name.replaceAll('"', '""')}"`,
        );
        statement.setReadBigInts(true);
        const rows = statement
          .all()
          .map((row) =>
            JSON.stringify(row, (_key, value) =>
              typeof value === 'bigint' ? value.toString() : value,
            ),
          )
          .sort();
        tables[name] = { rows: rows.length, sha256: sha(JSON.stringify(rows)) };
      }
      return tables;
    } finally {
      db.close();
    }
  }
  async function snapshotState() {
    const state = await native('bootstrap');
    return {
      state,
      invoices: await Promise.all(
        state.invoices.map((i) => native('get_invoice', { id: i.id })),
      ),
      payments: await native('list_payments', { filter: paymentFilter }),
      openings: await native('list_opening_receivables', { partyId: party.id }),
    };
  }
  async function reconcile(outstanding, sales, cash, count) {
    const state = await native('bootstrap');
    assert.equal(state.invoices.length, count);
    assert.equal(
      state.invoices.filter((i) => i.status === 'CANCELLED').length,
      1,
    );
    assert.equal(
      state.parties.find((p) => p.id === party.id).outstandingPaise,
      outstanding,
    );
    const receipts = await native('list_payments', { filter: paymentFilter });
    assert.equal(receipts.activeTotalPaise, cash);
    for (const kind of ['RECEIVABLES', 'STATEMENT', 'AGING']) {
      const data = await native('financial_report', {
        filter: { ...filter, partyId: party.id, kind },
      });
      assert.equal(data.balancePaise, outstanding, kind);
      if (kind === 'STATEMENT') {
        assert.equal(data.closingBalancePaise, outstanding);
        assert.equal(
          data.rows.find((r) => r.kind === 'NON_CASH_DISCOUNT').creditPaise,
          '100000',
        );
      }
    }
    const salesReport = await native('financial_report', {
      filter: { ...filter, kind: 'SALES' },
    });
    assert.equal(salesReport.debitPaise, sales);
    assert.equal(salesReport.totalRows, count - 1);
    const oldSales = await native('financial_report', {
      filter: {
        ...filter,
        kind: 'SALES',
        fromDate: '2026-10-09',
        toDate: '2026-10-09',
      },
    });
    assert.equal(oldSales.debitPaise, '1200000');
    return {
      outstandingPaise: outstanding,
      activeSalesPaise: sales,
      cashPaise: cash,
      nonCashPaise: '100000',
      invoiceCount: count,
      cancelledCount: 1,
    };
  }
  async function checkBackupBytes() {
    for (const savedFile of backupFiles)
      assert.equal(
        sha(await readFile(savedFile.path)),
        savedFile.sha256,
        savedFile.path,
      );
    assert.equal(sha(await readFile(sourcePath)), fixtureHash);
    assert.equal(sha(await readFile(fixture)), fixtureHash);
    assert.equal(sha(await readFile(database)), originalHash);
  }

  await check(
    'Recovery: exact production first-run, isolated profile and fictional source',
    async () => {
      await launch();
      assert.equal((await native('health')).schemaVersion, 6);
      assert.equal((await native('bootstrap')).business, null);
      await field('Business name').fill('Synthetic 0.1.3 Original Workspace');
      await button('Save business & start').click();
      await expect(
        page().getByRole('heading', { name: 'New Sale', exact: true }),
      ).toBeVisible();
      await native('create_party', {
        input: {
          name: 'Synthetic Original Sentinel',
          phone: '',
          address: '',
          city: 'Test City',
        },
      });
      await goTo('Settings');
      original = await native('bootstrap');
      originalHash = sha(await readFile(database));
      report.originalTables = await readOwnedDatabase(database);
      report.fixture = {
        path: sourcePath,
        sha256: fixtureHash,
        originalUnmodified: true,
      };
      await capture('original-synthetic-settings');
    },
  );

  await check(
    'Recovery: GUI import approval, exact initial reconciliation and idempotency',
    async () => {
      await button('Import Existing Data').click();
      await field('Old Backup File (JSON)').fill(sourcePath);
      await field('Last Date to Import').fill('2026-10-10');
      await button('Check Backup & Preview').click();
      await expect(page().getByLabel('Legacy import preview')).toBeVisible();
      await field('Save Imported Data In').fill(importedParent);
      await field('Confirm Import').fill('IMPORT INTO NEW PROFILE');
      const importButton = button('Import Old Data').last();
      await expect(importButton).toBeDisabled();
      await capture('import-independent-debt-blocked');
      await page()
        .getByRole('checkbox', {
          name: /I have reconciled and approve only genuine independent opening debt/,
        })
        .check();
      await expect(importButton).toBeDisabled();
      await button('Check Backup & Preview').click();
      await expect(
        page().getByRole('heading', {
          name: 'Backup checked successfully',
          exact: true,
        }),
      ).toBeVisible();
      const preview = await native('preview_legacy_import', {
        input: {
          sourcePath,
          cutoffDate: '2026-10-10',
          independentOpeningsApproved: true,
        },
      });
      assert.deepEqual(preview.errors, []);
      assert.equal(preview.openingTotalPaise, '250000');
      assert.equal(preview.invoiceOutstandingPaise, '800000');
      assert.equal(preview.settlementDiscountPaise, '100000');
      await field('Confirm Import').fill('IMPORT INTO NEW PROFILE');
      await importButton.click();
      const result = page().getByLabel('Open imported profile');
      await expect(result).toBeVisible();
      importedDirectory = await result
        .locator('p')
        .filter({ hasText: /^New profile:/ })
        .locator('.path-text')
        .textContent();
      assert.ok(
        normalized(importedDirectory).startsWith(
          `${normalized(importedParent)}\\`,
        ),
      );
      importedDatabase = join(importedDirectory, fileName);
      assert.deepEqual(await native('bootstrap'), original);
      assert.equal(sha(await readFile(database)), originalHash);
      const pointer = JSON.parse(
        await readFile(join(profile, 'xl-active-profile.json'), 'utf8'),
      );
      assert.equal(pointer.formatVersion, 1);
      assert.equal(
        normalized(pointer.directory),
        normalized(importedDirectory),
      );
      assert.equal(pointer.sourceSha256, preview.sourceSha256);
      const input = {
        sourcePath,
        cutoffDate: '2026-10-10',
        independentOpeningsApproved: true,
        sourceSha256: preview.sourceSha256,
        destinationParent: importedParent,
        confirmation: 'IMPORT INTO NEW PROFILE',
        syntheticOnly: true,
      };
      const directories = await readdir(importedParent);
      assert.equal(
        (await native('import_legacy', { input })).directory,
        importedDirectory,
      );
      await assert.rejects(
        native('import_legacy', {
          input: { ...input, sourceSha256: '0'.repeat(64) },
        }),
      );
      assert.deepEqual(await readdir(importedParent), directories);
      assert.deepEqual(
        await readOwnedDatabase(database),
        report.originalTables,
      );
      report.import = {
        preview,
        pointer,
        replaySameProfile: true,
        staleChecksumRejected: true,
      };
      await capture('import-verified');
      await closeNormally();
      // Normal WAL checkpointing may change the main file, never the logical records.
      report.originalCheckpoint = {
        liveMainFileSha256: originalHash,
        closedMainFileSha256: sha(await readFile(database)),
      };
      originalHash = report.originalCheckpoint.closedMainFileSha256;
      assert.deepEqual(
        await readOwnedDatabase(database),
        report.originalTables,
      );
      await launch(importedDirectory, true);
      const state = await native('bootstrap');
      assert.equal(state.parties.length, 1);
      assert.equal(state.items.length, 1);
      party = state.parties[0];
      item = state.items[0];
      report.initialReconciliation = await reconcile(
        '1050000',
        '1200000',
        '300000',
        3,
      );
      historical = await snapshotState();
      assert.equal(historical.openings.length, 1);
      assert.equal(historical.openings[0].amountPaise, '250000');
      assert.equal(historical.payments.totalRows, 1);
      await goTo('Sale');
      await field('Search invoices').fill('LEGACY-');
      for (const invoice of historical.invoices)
        await expect(
          button(`Open invoice ${invoice.invoiceNumber}`),
        ).toBeVisible();
      await button('Open invoice LEGACY-ACTIVE-1').click();
      await expect(page().getByTestId('invoice-print')).toContainText(
        'Synthetic saved orphan Item',
      );
      await expect(page().getByTestId('invoice-print')).toContainText(
        'Settlement discount (non-cash)',
      );
      await capture('imported-saved-snapshot');
    },
  );

  await check(
    'Recovery: draft close/restart, F8 exact sale and immutable historical snapshots',
    async () => {
      await goTo(/^New Sale/);
      const partyInput = page().getByRole('combobox', {
        name: 'Party',
        exact: true,
      });
      await partyInput.fill(party.name);
      await expect(
        page()
          .getByRole('listbox', { name: 'Party choices' })
          .getByRole('option'),
      ).toHaveCount(1);
      await partyInput.press('Enter');
      const itemInput = page().getByRole('combobox', {
        name: 'Item 1',
        exact: true,
      });
      await itemInput.fill(item.name);
      await expect(
        page()
          .getByRole('listbox', { name: 'Item 1 choices' })
          .getByRole('option'),
      ).toHaveCount(1);
      await itemInput.press('Enter');
      await field('Bill date').fill('21/10/2026');
      await field('Qty 1').fill('1');
      await field('Rate 1').fill('123.45');
      await page().keyboard.press('Escape');
      await field('Received now (₹)').fill('23.45');
      await page()
        .getByLabel(/^Notes \(optional\)/)
        .fill('SYNTHETIC-013-RECOVERY');
      await expect
        .poll(async () => (await native('bootstrap')).draft?.notes)
        .toBe('SYNTHETIC-013-RECOVERY');
      await expect
        .poll(async () => (await native('bootstrap')).draft?.receivedPaise)
        .toBe('2345');
      draft = (await native('bootstrap')).draft;
      assert.equal(draft.lines[0].ratePaise, '12345');
      assert.equal(draft.lines[0].itemId, item.id);
      assert.equal(draft.lines[0].packs, '');
      await capture('draft-before-restart');
      await closeNormally(true);
      const beforeRestart = await readOwnedDatabase(importedDatabase);
      await launch(importedDirectory, true);
      assert.deepEqual((await native('bootstrap')).draft, draft);
      assert.deepEqual(
        await readOwnedDatabase(importedDatabase),
        beforeRestart,
      );
      await button('Resume draft').click();
      await page().keyboard.press('Escape');
      await expect(field('Rate 1')).toHaveValue('123.45');
      await expect(page().getByLabel(/^Notes \(optional\)/)).toHaveValue(
        'SYNTHETIC-013-RECOVERY',
      );
      await capture('draft-recovered');
      await page().keyboard.press('F8');
      await expect(page().getByTestId('invoice-print')).toBeVisible();
      const state = await native('bootstrap');
      assert.equal(state.draft, null);
      const row = state.invoices.find(
        (i) => !historical.state.invoices.some((old) => old.id === i.id),
      );
      saved = await native('get_invoice', { id: row.id });
      assert.equal(saved.invoiceNumber, 'XL/2026-27/000001');
      assert.equal(saved.totalPaise, '12345');
      assert.equal(saved.receivedPaise, '2345');
      assert.equal(saved.balancePaise, '10000');
      assert.equal(
        (await native('create_invoice', { input: draft })).id,
        saved.id,
      );
      await page().keyboard.press('F8');
      report.afterSale = await reconcile('1060000', '1212345', '302345', 4);
      for (const old of historical.invoices)
        assert.deepEqual(await native('get_invoice', { id: old.id }), old);
      await capture('new-saved-invoice');
    },
  );

  await check(
    'Recovery: GUI mixed receipt, exact 1051000-paise debt and original-date Reports',
    async () => {
      await goTo('Payment-In');
      const picker = page().getByRole('combobox', {
        name: 'Party',
        exact: true,
      });
      await picker.fill(party.name);
      await page()
        .getByRole('option')
        .filter({ has: page().getByText(party.name, { exact: true }) })
        .click();
      await field('Receipt amount (₹)').fill('90.00');
      await field('Payment date').fill('21/10/2026');
      await field('Reference').fill('SYNTHETIC-013-MIXED-RECEIPT');
      await field('Allocate to LEGACY-ACTIVE-1').fill('50.00');
      await page()
        .getByLabel(/^Allocate to Opening /)
        .fill('40.00');
      await button('Save receipt').click();
      await expect
        .poll(
          async () => (await native('bootstrap')).parties[0].outstandingPaise,
        )
        .toBe('1051000');
      const receipts = await native('list_payments', { filter: paymentFilter });
      assert.equal(receipts.totalRows, 3);
      const mixed = receipts.rows.find(
        (r) => r.reference === 'SYNTHETIC-013-MIXED-RECEIPT',
      );
      assert.equal(mixed.amountPaise, '9000');
      assert.equal(mixed.allocations[0].amountPaise, '5000');
      assert.equal(mixed.openingAllocations[0].amountPaise, '4000');
      const paymentInput = Object.fromEntries(
        [
          'idempotencyKey',
          'partyId',
          'paymentDate',
          'amountPaise',
          'method',
          'reference',
          'notes',
          'allocations',
          'openingAllocations',
        ].map((key) => [key, mixed[key]]),
      );
      assert.equal(
        (await native('create_payment', { input: paymentInput })).id,
        mixed.id,
      );
      report.finalReconciliation = await reconcile(
        '1051000',
        '1212345',
        '311345',
        4,
      );
      for (const old of historical.invoices)
        assert.deepEqual(
          immutable(await native('get_invoice', { id: old.id })),
          immutable(old),
        );
      assert.deepEqual(
        receipts.rows.find((r) => r.id === historical.payments.rows[0].id),
        historical.payments.rows[0],
      );
      const openings = await native('list_opening_receivables', {
        partyId: party.id,
      });
      assert.equal(openings.length, 1);
      assert.equal(openings[0].balancePaise, '246000');
      finalState = await snapshotState();
      finalPayments = receipts;
      report.records = { historical, saved, draft, finalState };
      await capture('mixed-receipt-allocations');
      await goTo('Reports');
      await capture('reconciled-reports');
    },
  );

  await check(
    'Recovery: verified GUI backups, unique versions and corruption rejection preserve bytes',
    async () => {
      await goTo('Settings');
      const backupCard = page().locator('.backup-card');
      await backupCard.getByText('Technical Details', { exact: true }).click();
      await field('Backup location (advanced)').fill(output);
      await button('Backup Now').click();
      await expect(backupCard.getByRole('status')).toContainText(
        'Backup saved and checked.',
      );
      firstBackup = (await native('backup_status')).lastBackup;
      await button('Backup Now').click();
      await expect
        .poll(async () => (await native('backup_status')).lastBackup.directory)
        .not.toBe(firstBackup.directory);
      secondBackup = (await native('backup_status')).lastBackup;
      assert.equal((await native('backup_status')).destination, output);
      backupFiles = [];
      for (const backup of [firstBackup, secondBackup]) {
        assert.deepEqual(
          await native('validate_backup', {
            backupDirectory: backup.directory,
          }),
          backup.manifest,
        );
        assert.equal(
          sha(await readFile(join(backup.directory, fileName))),
          backup.manifest.databaseSha256,
        );
        for (const name of [fileName, 'manifest.json']) {
          const path = join(backup.directory, name);
          backupFiles.push({ path, sha256: sha(await readFile(path)) });
        }
      }
      await capture('backup-verified');
      const corrupt = join(output, 'corrupt-copy');
      await mkdir(corrupt);
      await copyFile(
        join(secondBackup.directory, 'manifest.json'),
        join(corrupt, 'manifest.json'),
      );
      const bytes = Buffer.from(
        await readFile(join(secondBackup.directory, fileName)),
      );
      bytes[128] ^= 1;
      await writeFile(join(corrupt, fileName), bytes, { flag: 'wx' });
      const beforeFailure = await readOwnedDatabase(importedDatabase);
      const activeBytes = sha(await readFile(importedDatabase));
      await field('Backup folder (advanced)').fill(corrupt);
      await button('Verify selected backup').click();
      await expect(backupCard.getByRole('alert')).toContainText(/checksum/i);
      await expect(button('Restore Backup')).toHaveCount(0);
      await assert.rejects(
        native('restore_backup_copy', {
          backupDirectory: corrupt,
          expectedSha256: secondBackup.manifest.databaseSha256,
          confirmed: true,
        }),
      );
      assert.equal(sha(await readFile(importedDatabase)), activeBytes);
      assert.deepEqual(
        await readOwnedDatabase(importedDatabase),
        beforeFailure,
      );
      await checkBackupBytes();
      report.backups = {
        firstBackup,
        secondBackup,
        protectedFiles: backupFiles,
        corruptionRejected: true,
        activeDatabaseUnchanged: true,
      };
      await capture('corrupt-backup-rejected');
    },
  );

  await check(
    'Recovery: isolated restore, explicit workspace switch and original data preservation',
    async () => {
      await field('Backup folder (advanced)').fill(secondBackup.directory);
      await button('Verify selected backup').click();
      await expect(button('Restore Backup')).toBeDisabled();
      const activeBeforeRestore = sha(await readFile(importedDatabase));
      const tablesBeforeRestore = await readOwnedDatabase(importedDatabase);
      await page()
        .getByRole('checkbox', {
          name: /I understand this opens a separate saved copy/,
        })
        .check();
      await button('Restore Backup').click();
      await expect(button('Open Restored Data')).toBeVisible();
      restoredDirectory = await page()
        .getByLabel('Restored workspace')
        .locator('.path-text')
        .textContent();
      assert.ok(
        normalized(restoredDirectory).startsWith(
          `${normalized(importedDirectory)}\\`,
        ),
      );
      assert.equal(
        normalized((await native('health')).databasePath),
        normalized(importedDatabase),
      );
      assert.equal(sha(await readFile(importedDatabase)), activeBeforeRestore);
      assert.equal(
        sha(await readFile(join(restoredDirectory, fileName))),
        secondBackup.manifest.databaseSha256,
      );
      await capture('restore-ready-before-switch');
      if (report.recoveryFixExpected) {
        const blocker = join(restoredDirectory, 'verified-backups');
        await writeFile(
          blocker,
          'Synthetic controlled startup backup blocker',
          { flag: 'wx' },
        );
        await button('Open Restored Data').click();
        await expect(
          page().locator('.backup-card').getByRole('alert'),
        ).toContainText('safety backup failed');
        assert.equal(
          normalized((await native('health')).databasePath),
          normalized(importedDatabase),
        );
        assert.equal(
          sha(await readFile(join(restoredDirectory, fileName))),
          secondBackup.manifest.databaseSha256,
        );
        assert.deepEqual(
          await readOwnedDatabase(importedDatabase),
          tablesBeforeRestore,
        );
        await checkBackupBytes();
        await capture('startup-refused-before-activation');
        await unlink(blocker);
        report.startupFailureRetry = {
          refusedBeforeActivation: true,
          pristineCopyPreserved: true,
          originalAndBackupsUnchanged: true,
          sameConfirmedCopyRetried: true,
        };
      }
      await button('Open Restored Data').click();
      // The supported action reloads the renderer; in-flight reads are correctly rejected.
      await expect(
        page().getByRole('heading', { name: 'New Sale', exact: true }),
      ).toBeVisible();
      await expect
        .poll(async () => normalized((await native('health')).databasePath))
        .toBe(normalized(join(restoredDirectory, fileName)));
      assert.deepEqual((await snapshotState()).invoices, finalState.invoices);
      assert.deepEqual(
        await native('list_payments', { filter: paymentFilter }),
        finalPayments,
      );
      await reconcile('1051000', '1212345', '311345', 4);
      if (report.recoveryFixExpected) {
        const switched = await native('health');
        assert.ok(
          switched.startupBackupStatus.startsWith(
            'Automatic startup backup verified:',
          ),
        );
        const directory = switched.startupBackupStatus.slice(
          'Automatic startup backup verified: '.length,
        );
        const manifest = await native('validate_backup', {
          backupDirectory: directory,
        });
        report.preActivationSafetyBackup = { directory, manifest };
      }
      const pointer = JSON.parse(
        await readFile(
          join(importedDirectory, 'xl-active-profile.json'),
          'utf8',
        ),
      );
      assert.equal(pointer.formatVersion, 2);
      assert.equal(
        normalized(pointer.directory),
        normalized(restoredDirectory),
      );
      assert.ok(pointer.restoredId);
      assert.deepEqual(
        await readOwnedDatabase(importedDatabase),
        tablesBeforeRestore,
      );
      await checkBackupBytes();
      await capture('restored-workspace-open');
      report.selection = {
        importedPointer: report.import.pointer,
        restoredPointer: pointer,
        explicitGuiSwitch: true,
        installedShortcutSelection:
          'NOT RUN - explicit profile argument overrides default selection',
      };
      await closeNormally();
      protectedTables = await readOwnedDatabase(
        join(restoredDirectory, fileName),
      );
      report.importedBeforeRestart = {
        databaseSha256: sha(await readFile(importedDatabase)),
        tables: await readOwnedDatabase(importedDatabase),
      };
      await launch(restoredDirectory, true);
      await expect(
        page().getByRole('heading', { name: 'New Sale', exact: true }),
      ).toBeVisible();
      assert.deepEqual((await snapshotState()).invoices, finalState.invoices);
      assert.deepEqual(
        await native('list_payments', { filter: paymentFilter }),
        finalPayments,
      );
      assert.equal((await native('bootstrap')).draft, null);
      assert.equal((await native('backup_status')).destination, output);
      await reconcile('1051000', '1212345', '311345', 4);
      if (report.recoveryFixExpected) {
        await expect
          .poll(async () => (await native('health')).startupBackupStatus)
          .toMatch(/^Automatic startup backup verified:/);
        report.health = await native('health');
        const directory = report.health.startupBackupStatus.slice(
          'Automatic startup backup verified: '.length,
        );
        report.restartSafetyBackup = {
          directory,
          manifest: await native('validate_backup', {
            backupDirectory: directory,
          }),
        };
        const sibling = await native('restore_backup_copy', {
          backupDirectory: secondBackup.directory,
          expectedSha256: secondBackup.manifest.databaseSha256,
          confirmed: true,
        });
        assert.equal(
          dirname(normalized(sibling.directory)),
          dirname(normalized(restoredDirectory)),
        );
        assert.notEqual(
          normalized(sibling.directory),
          normalized(restoredDirectory),
        );
        assert.equal(
          sha(await readFile(join(sibling.directory, fileName))),
          secondBackup.manifest.databaseSha256,
        );
        assert.equal(
          normalized((await native('health')).databasePath),
          normalized(join(restoredDirectory, fileName)),
        );
        report.siblingRestore = {
          directory: sibling.directory,
          stableContainer: dirname(normalized(sibling.directory)),
          activeWorkspaceUnchanged: true,
        };
      }
      await checkBackupBytes();
      await goTo('Settings');
      await capture('restored-restart-settings');
      await closeNormally();
      assert.deepEqual(
        await readOwnedDatabase(join(restoredDirectory, fileName)),
        protectedTables,
      );
      assert.equal(
        sha(await readFile(importedDatabase)),
        report.importedBeforeRestart.databaseSha256,
      );
      assert.deepEqual(
        await readOwnedDatabase(importedDatabase),
        report.importedBeforeRestart.tables,
      );
      assert.deepEqual(
        await readOwnedDatabase(database),
        report.originalTables,
      );
      await checkBackupBytes();
      report.restoration = {
        importedDirectory,
        restoredDirectory,
        preservedOriginalDatabaseSha256: originalHash,
        restoredTables: protectedTables,
        sourceAndBackupsUnchanged: true,
        normalExits: report.exits.length,
      };
    },
  );
}
