/** Focused real Windows GUI/IPC checks. Only the harness-owned synthetic profile. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  mkdir,
  readFile,
  writeFile,
  copyFile,
  realpath,
} from 'node:fs/promises';
import { resolve } from 'node:path';
export async function workspaceToolsAcceptance({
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
}) {
  const originalDirectory = process.env.XL_WINDOWS_PROFILE_DIR;
  assert.ok(originalDirectory, 'Never use the installed default profile');
  const parent = resolve(output, 'Customer backup folders with spaces');
  await mkdir(parent);
  const today = new Date(Date.now() + 19800000).toISOString().slice(0, 10);
  let copy;
  try {
    await click(await button('Parties'));
    await click(await button('Add Party'));
    await fill('Party name', 'Synthetic Manual Opening Customer');
    await fill('Opening Balance (INR)', '1234.57');
    await screenshot('manual-opening-add-party');
    await click(await button('Create Party'));
    const customer = await until(
      async () =>
        (await native('bootstrap')).parties.find(
          (row) => row.name === 'Synthetic Manual Opening Customer',
        ),
      'Manual Party not created',
    );
    assert.equal(customer.outstandingPaise, '123457');
    const openings = await native('list_opening_receivables', {
      partyId: customer.id,
    });
    assert.equal(openings.length, 1);
    assert.equal(openings[0].source, 'MANUAL');
    assert.equal(openings[0].batchId, null);
    await click(await button('New Sale'));
    await click(await button('+ Add Party'));
    await fill('Party name', 'Synthetic Quick Zero Customer');
    assert.equal(
      await execute((node) => node.value, await field('Opening Balance (INR)')),
      '0.00',
    );
    await click(await button('Create Party'));
    await until(
      async () =>
        (await native('bootstrap')).parties.some(
          (row) => row.name === 'Synthetic Quick Zero Customer',
        ),
      'Quick-create zero Party not saved',
    );
    assert.equal(
      (await native('bootstrap')).parties.find(
        (row) => row.name === 'Synthetic Quick Zero Customer',
      ).outstandingPaise,
      '0',
    );
    await click(await button('Payment-In'));
    await click(await button('Discard invoice'));
    await until(
      () =>
        execute(
          () =>
            document.querySelector('h1')?.textContent === 'Payment-In' &&
            !!document.querySelector('select'),
        ),
      'Payment-In navigation did not finish clearing the draft',
    );
    await chooseParty(customer.name);
    await fill('Receipt amount (₹)', '234.57');
    await fill('Reference', 'Synthetic manual partial receipt');
    await fill('Allocate to Opening receivable', '234.57');
    await click(await button('Save receipt'));
    await until(
      async () =>
        (await native('bootstrap')).parties.find(
          (row) => row.id === customer.id,
        ).outstandingPaise === '100000',
      'Manual opening payment did not reconcile',
    );
    const filter = {
      partyId: customer.id,
      fromDate: null,
      toDate: null,
      offset: 0,
      limit: 200,
    };
    const receipt = (await native('list_payments', { filter })).rows.find(
      (row) => row.reference === 'Synthetic manual partial receipt',
    );
    assert.ok(receipt);
    assert.equal(receipt.openingAllocations.length, 1);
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
        }, receipt.id),
      'Eligible receipt reversal action not found',
    );
    await click(reverse);
    await fill('Reason for reversal', 'Synthetic manual opening reversal');
    await click(await button('Reverse receipt'));
    await until(
      async () =>
        (await native('bootstrap')).parties.find(
          (row) => row.id === customer.id,
        ).outstandingPaise === '123457',
      'Reversal did not restore opening principal',
    );
    for (const kind of ['RECEIVABLES', 'STATEMENT', 'AGING'])
      assert.equal(
        (
          await native('financial_report', {
            filter: { ...filter, kind, asOfDate: today },
          })
        ).balancePaise,
        '123457',
      );
    await screenshot('manual-opening-payment-reversed');
    await click(await button('Settings'));
    const firstPicker = await selectNativeFolder(
      'Backup Now',
      'Choose backup destination folder',
      parent,
      'customer-backup-native-picker',
    );
    const first = await until(
      async () => (await native('backup_status')).lastBackup,
      'First one-click backup not verified',
    );
    assert.ok(first.directory.startsWith(parent));
    const backupBytes = await readFile(
      resolve(first.directory, 'xl-billing-test-profile.sqlite3'),
    );
    const backupHash = createHash('sha256').update(backupBytes).digest('hex');
    await click(await button('Backup Now'));
    const second = await until(async () => {
      const value = (await native('backup_status')).lastBackup;
      return value.directory !== first.directory ? value : null;
    }, 'Remembered location did not create another unique backup');
    assert.equal((await native('backup_status')).destination, parent);
    assert.equal(
      (await native('validate_backup', { backupDirectory: first.directory }))
        .databaseSha256,
      backupHash,
    );
    const cancellation = await selectNativeFolder(
      'Choose Backup',
      'Choose existing XL Billing backup',
      null,
      'customer-restore-picker-cancel',
    );
    assert.equal(cancellation.cancelled, true);
    const corrupt = resolve(output, 'Synthetic corrupt backup');
    await mkdir(corrupt);
    await copyFile(
      resolve(first.directory, 'manifest.json'),
      resolve(corrupt, 'manifest.json'),
    );
    await writeFile(
      resolve(corrupt, 'xl-billing-test-profile.sqlite3'),
      'synthetic corruption',
    );
    await selectNativeFolder(
      'Choose Backup',
      'Choose existing XL Billing backup',
      corrupt,
      'customer-corrupt-backup-picker',
    );
    assert.match(
      await execute(
        () => document.querySelector('[role="alert"]')?.textContent ?? '',
      ),
      /checksum|size/i,
    );
    assert.equal(
      await execute(() =>
        [...document.querySelectorAll('button')].some(
          (node) => node.textContent.trim() === 'Restore Backup',
        ),
      ),
      false,
    );
    // The latest snapshot contains the settings saved after the first verified
    // backup. A first-ever snapshot predates its own success record.
    await selectNativeFolder(
      'Choose Backup',
      'Choose existing XL Billing backup',
      second.directory,
      'customer-valid-restore-picker',
    );
    const restore = await button('Restore Backup');
    assert.equal(await execute((node) => node.disabled, restore), true);
    // The Windows folder picker may return a real 8.3 alias for a long path.
    // Require the rendered preview to identify the exact same existing folder,
    // not merely a matching basename or a literal path representation.
    const preview = await execute(() => {
      const details = document.querySelector(
        '[aria-label="Verified backup details"]',
      );
      const folder = details?.querySelector('dd.path-text');
      return {
        ready:
          details?.textContent.includes('Backup is ready to restore') ?? false,
        folder: folder?.textContent ?? null,
        visible:
          !!folder?.getClientRects().length && !folder.closest('[hidden]'),
      };
    });
    await screenshot('restore-preview-before-assertion');
    assert.equal(preview.ready, true, 'Verified restore preview must be ready');
    assert.ok(
      preview.visible && preview.folder,
      'Selected backup folder must be rendered',
    );
    const expectedDirectory = await realpath(second.directory);
    const displayedDirectory = await realpath(preview.folder);
    await writeFile(
      resolve(output, 'restore-preview-directory-identity.json'),
      JSON.stringify(
        {
          selected: second.directory,
          displayed: preview.folder,
          expectedDirectory,
          displayedDirectory,
        },
        null,
        2,
      ),
    );
    assert.equal(
      displayedDirectory,
      expectedDirectory,
      'Verified restore preview must show the exact selected backup directory',
    );
    assert.equal(
      (await native('validate_backup', { backupDirectory: preview.folder }))
        .databaseSha256,
      second.manifest.databaseSha256,
      'Displayed directory must contain the exact verified backup',
    );
    const sourceState = await native('bootstrap');
    await click(
      await execute(() =>
        document.querySelector('.backup-option input[type="checkbox"]'),
      ),
    );
    await click(restore);
    await until(
      () =>
        execute(
          () =>
            !![...document.querySelectorAll('button')].find(
              (node) => node.textContent.trim() === 'Open Restored Data',
            ),
        ),
      'Restored copy not ready',
    );
    assert.deepEqual(
      await native('bootstrap'),
      sourceState,
      'Restore must leave the active profile unchanged',
    );
    await screenshot('backup-restore-customer-ready');
    copy = await execute(
      () =>
        document.querySelector('[aria-label="Restored workspace"] .path-text')
          ?.textContent,
    );
    assert.ok(copy?.startsWith(originalDirectory));
    await native('create_party', {
      input: {
        name: 'Synthetic Original Only After Backup',
        phone: '',
        address: '',
      },
    });
    await click(await button('Open Restored Data'));
    await until(
      async () =>
        (await native('health')).databasePath
          .replaceAll('\\', '/')
          .toLowerCase() ===
        resolve(copy, 'xl-billing-test-profile.sqlite3')
          .replaceAll('\\', '/')
          .toLowerCase(),
      'In-app workspace did not switch',
    );
    await until(
      () =>
        execute(() => !!document.querySelector('input[aria-label="Party"]')),
      'Restored UI did not reload',
    );
    const recovered = await native('bootstrap');
    assert.ok(
      !recovered.parties.some(
        (row) => row.name === 'Synthetic Original Only After Backup',
      ),
    );
    assert.equal(
      recovered.parties.find((row) => row.id === customer.id).outstandingPaise,
      '123457',
    );
    assert.equal(
      (await native('list_payments', { filter })).rows.find(
        (row) => row.id === receipt.id,
      ).status,
      'REVERSED',
    );
    const selection = JSON.parse(
      await readFile(
        resolve(originalDirectory, 'xl-active-profile.json'),
        'utf8',
      ),
    );
    assert.equal(selection.formatVersion, 2);
    assert.equal(
      selection.directory.replaceAll('\\', '/').replace(/^\/\/\?\//, ''),
      copy.replaceAll('\\', '/'),
    );
    await click(await button('Settings'));
    assert.equal((await native('backup_status')).destination, parent);
    await screenshot('restored-workspace-settings');
    await stop();
    await start({ profileDirectory: copy });
    assert.deepEqual(
      await native('bootstrap'),
      recovered,
      'Native restart changed recovered records',
    );
    assert.equal((await native('backup_status')).destination, parent);
    assert.equal(
      createHash('sha256')
        .update(
          await readFile(
            resolve(first.directory, 'xl-billing-test-profile.sqlite3'),
          ),
        )
        .digest('hex'),
      backupHash,
    );
    report.workspaceTools = {
      restoredDirectory: copy,
      backupDirectories: [first.directory, second.directory],
      manualOpeningPaise: '123457',
      partialReceiptPaise: '23457',
      afterPartialPaise: '100000',
      afterReversalPaise: '123457',
      firstPicker,
      cancellation,
      normalInstalledShortcut:
        'NOT_RUN: pointer persistence covered in Rust; restart uses an explicit disposable profile',
    };
    return {
      ...report.workspaceTools,
      inAppSwitch: true,
      guiQuickCreateZero: true,
      guiRegisterPositive: true,
      corruptionRejected: true,
      originalBackupUnchanged: true,
      nativeRestart: true,
    };
  } finally {
    await stop();
    await start();
    if (copy)
      assert.equal(
        (await native('backup_status')).destination,
        parent,
        'Original workspace must remember its backup location after restart',
      );
    if (copy)
      assert.ok(
        (await native('bootstrap')).parties.some(
          (row) => row.name === 'Synthetic Original Only After Backup',
        ),
        'Original workspace was not preserved',
      );
  }
}
