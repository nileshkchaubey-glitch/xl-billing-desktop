/** Native Windows acceptance scenario: Customer backup, manual opening and verified isolated restore. Uses helpers from native-harness.mjs. */
import assert from 'node:assert/strict';
import { workspaceToolsAcceptance } from './workspace-tools-acceptance.mjs';
import { resolve } from 'node:path';
import {
  output,
  report,
  execute,
  until,
  native,
  selectNativeFolder,
  start,
  stop,
  field,
  button,
  click,
  fill,
  chooseParty,
  screenshot,
} from './native-harness.mjs';

export const customerBackupAndOpening = () =>
  workspaceToolsAcceptance({
    native,
    click,
    button,
    fill,
    field,
    chooseParty,
    execute,
    until,
    selectNativeFolder,
    screenshot,
    start,
    stop,
    output,
    report,
  });

export const verifiedBackupAndIsolatedRestore = async () => {
  const destinationDirectory = resolve(output, 'verified-backup');
  const restoreProfileDirectory = resolve(output, 'restored-synthetic-profile');
  const before = await native('bootstrap');
  const receiptsBefore = await native('list_payments', {
    filter: {
      partyId: null,
      fromDate: null,
      toDate: null,
      offset: 0,
      limit: 200,
    },
  });
  const backup = await native('create_backup', { destinationDirectory });
  assert.equal(backup.manifest.schemaVersion, 16);
  assert.ok(backup.manifest.databaseBytes > 0);
  assert.match(backup.manifest.databaseSha256, /^[a-f0-9]{64}$/);
  assert.deepEqual(
    await native('validate_backup', {
      backupDirectory: destinationDirectory,
    }),
    backup.manifest,
  );
  const restored = await native('restore_backup', {
    backupDirectory: destinationDirectory,
    destinationDirectory: restoreProfileDirectory,
    confirmation: 'RESTORE TO NEW TEST PROFILE',
  });
  assert.deepEqual(restored.manifest, backup.manifest);
  assert.deepEqual(await native('bootstrap'), before);
  assert.deepEqual(
    await native('list_payments', {
      filter: {
        partyId: null,
        fromDate: null,
        toDate: null,
        offset: 0,
        limit: 200,
      },
    }),
    receiptsBefore,
  );
  assert.equal((await native('health')).integrity, 'ok');
  assert.equal((await native('health')).foreignKeyViolations, 0);
  report.restoreProfileDirectory =
    report.ownerBackupRestoredProfileDirectory ?? restoreProfileDirectory;
  report.restoreBackupDirectory = destinationDirectory;
  report.restoreBackupSha256 = backup.manifest.databaseSha256;
  report.restoreExpected = {
    invoiceCount: before.invoices.length,
    businessName: before.business.name,
    receiptCount: receiptsBefore.totalRows,
  };
  await click(await button('Settings'));
  await screenshot('backup-restore-native');
  return {
    backupDirectory: destinationDirectory,
    restoreProfileDirectory,
    manifest: backup.manifest,
    liveProfileUnchanged: true,
    expectedRestoredData: report.restoreExpected,
  };
};
