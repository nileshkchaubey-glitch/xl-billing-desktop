import { expect, test } from '@playwright/test';
import {
  cp,
  mkdtemp,
  readFile,
  realpath,
  rm,
  writeFile,
} from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import type {
  BackupManifest,
  BackupPreview,
  Bootstrap,
  Health,
  Invoice,
  PaymentPage,
} from '../../packages/contracts';
import {
  assertNoSeriousAccessibilityIssues,
  backendCommand,
  chooseParty,
  chooseReport,
  goToPage,
  seedMasters,
  syntheticInvoice,
} from './helpers';

test.beforeEach(async ({ page, request }) => {
  expect((await request.post('/__test/reset')).ok()).toBe(true);
  await page.clock.setFixedTime(new Date('2026-10-16T06:00:00Z'));
});

test('Payment-In validates allocations, saves once, survives restart and reverses through the GUI', async ({
  page,
  request,
}, testInfo) => {
  const { party, items } = await seedMasters(request);
  const first = await backendCommand<Invoice>(request, 'create_invoice', {
    input: syntheticInvoice(party, items[0], 'qa-gui-first'),
  });
  const second = await backendCommand<Invoice>(request, 'create_invoice', {
    input: {
      ...syntheticInvoice(party, items[0], 'qa-gui-second'),
      lines: [{ itemId: items[0].id, packs: '', qty: '50', ratePaise: '420' }],
    },
  });
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'New Sale', exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel('Party', { exact: true })).toBeFocused();
  await goToPage(page, 'Payment-In');
  await expect(
    page.getByRole('heading', { name: 'Payment-In', exact: true }),
  ).toBeVisible();
  await chooseParty(page, party.name);
  await page.getByLabel('Receipt amount (₹)', { exact: true }).fill('100.00');
  await page
    .getByRole('combobox', { name: /^Payment method/ })
    .selectOption('UPI');
  await page
    .getByLabel('Reference', { exact: true })
    .fill('Synthetic GUI receipt');
  await page
    .getByLabel(`Allocate to ${first.invoiceNumber}`, { exact: true })
    .fill('40.00');
  await page.getByRole('button', { name: 'Save receipt', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText(
    'Match the full amount to bills: ₹60.00 left to match.',
  );
  await expect(
    page.getByLabel('Receipt amount (₹)', { exact: true }),
  ).toHaveValue('100.00');
  expect(
    (
      await backendCommand<PaymentPage>(request, 'list_payments', {
        filter: {
          partyId: party.id,
          fromDate: null,
          toDate: null,
          offset: 0,
          limit: 100,
        },
      })
    ).totalRows,
  ).toBe(0);
  await page
    .getByLabel(`Allocate to ${second.invoiceNumber}`, { exact: true })
    .fill('60.00');
  await page.getByRole('button', { name: 'Save receipt', exact: true }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'saved: ₹100.00' }),
  ).toBeVisible();
  await expect(
    page.getByText('1 receipts · Active total ₹100.00', { exact: true }),
  ).toBeVisible();
  const receiptHistory = page.getByRole('region', {
    name: 'Receipt history records',
  });
  await expect
    .poll(() =>
      receiptHistory.evaluate((el) => el.scrollWidth - el.clientWidth),
    )
    .toBe(0);
  // #53: Payment-In register has a total row, sort, Export CSV and Print.
  const receiptTotal = receiptHistory.locator('tfoot tr');
  await expect(receiptTotal).toContainText('Total (1 active)');
  await expect(receiptTotal).toContainText('₹100.00');
  const amountHeading = receiptHistory.getByRole('columnheader', {
    name: 'Amount',
    exact: true,
  });
  await expect(amountHeading).toHaveAttribute('aria-sort', 'none');
  await receiptHistory
    .getByRole('button', { name: 'Sort by Amount', exact: true })
    .click();
  await expect(amountHeading).toHaveAttribute('aria-sort', 'ascending');
  const receiptCsv = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export CSV', exact: true }).click();
  const receiptFile = await receiptCsv;
  expect(receiptFile.suggestedFilename()).toBe('XL-Payment-In-register.csv');
  const receiptChunks: Buffer[] = [];
  for await (const chunk of await receiptFile.createReadStream())
    receiptChunks.push(Buffer.from(chunk));
  const receiptLines = Buffer.concat(receiptChunks)
    .toString('utf8')
    .replace(/^\uFEFF/, '')
    .split('\r\n');
  expect(receiptLines).toHaveLength(3);
  expect(receiptLines[0]).toContain('"Receipt date","Party","Receipt ID"');
  expect(receiptLines[1]).toContain('"100.00"');
  expect(receiptLines[2]).toBe(
    '"Total (1 active)","","","","100.00","","","","","","","",""',
  );
  await page.evaluate(() => {
    const calls = { count: 0 };
    (window as unknown as { __printCalls: typeof calls }).__printCalls = calls;
    window.print = () => {
      calls.count += 1;
    };
  });
  await page.getByRole('button', { name: 'Print', exact: true }).click();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as unknown as { __printCalls: { count: number } })
            .__printCalls.count,
      ),
    )
    .toBe(1);
  await assertNoSeriousAccessibilityIssues(page);
  await page.screenshot({
    path: testInfo.outputPath('payment-in.png'),
    fullPage: true,
  });
  expect(
    (await backendCommand<Invoice>(request, 'get_invoice', { id: first.id }))
      .balancePaise,
  ).toBe('6500');
  expect(
    (await backendCommand<Invoice>(request, 'get_invoice', { id: second.id }))
      .balancePaise,
  ).toBe('15000');
  await request.post('/__test/restart');
  await page.reload();
  await goToPage(page, 'Payment-In');
  await expect(
    page.getByRole('heading', { name: 'Payment-In', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText('Synthetic GUI receipt', { exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Reverse', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Reverse receipt?' });
  await assertNoSeriousAccessibilityIssues(page);
  await expect(
    dialog.getByRole('button', { name: 'Reverse receipt', exact: true }),
  ).toBeDisabled();
  await dialog
    .getByLabel('Reason for reversal', { exact: true })
    .fill('Synthetic QA mistaken receipt');
  await dialog
    .getByRole('button', { name: 'Reverse receipt', exact: true })
    .click();
  await expect(
    page.getByText('Receipt reversed. The bills are due again.'),
  ).toBeVisible();
  await expect(
    page.getByRole('cell', {
      name: 'Reversed Synthetic QA mistaken receipt',
      exact: true,
    }),
  ).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath('receipt-reversed.png'),
    fullPage: true,
  });
  expect(
    (await backendCommand<Invoice>(request, 'get_invoice', { id: first.id }))
      .balancePaise,
  ).toBe('10500');
  expect(
    (await backendCommand<Invoice>(request, 'get_invoice', { id: second.id }))
      .balancePaise,
  ).toBe('21000');
});

test('Party statement filters dates and exports the same saved numerical totals', async ({
  page,
  request,
}, testInfo) => {
  const { party, items } = await seedMasters(request);
  const invoice = await backendCommand<Invoice>(request, 'create_invoice', {
    input: {
      ...syntheticInvoice(party, items[0], 'qa-report-gui'),
      receivedPaise: '2500',
    },
  });
  await backendCommand(request, 'create_payment', {
    input: {
      idempotencyKey: 'qa-report-payment',
      partyId: party.id,
      paymentDate: '2026-10-16',
      amountPaise: '3000',
      method: 'Cash',
      reference: 'Synthetic report receipt',
      notes: '',
      allocations: [{ invoiceId: invoice.id, amountPaise: '3000' }],
    },
  });
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'New Sale', exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel('Party', { exact: true })).toBeFocused();
  await goToPage(page, 'Reports');
  await expect(
    page.getByRole('heading', { name: 'Reports', exact: true }),
  ).toBeVisible();
  await chooseReport(page, 'Party Statement');
  await chooseParty(page, party.name);
  await page
    .getByLabel('Dates', { exact: true })
    .selectOption({ label: 'Choose dates' });
  await page.getByLabel('From date', { exact: true }).fill('16/10/2026');
  await page.getByLabel('To date', { exact: true }).fill('16/10/2026');
  await page.getByRole('button', { name: 'Run report', exact: true }).click();
  const summary = page.getByRole('region', {
    name: 'Report financial summary',
    exact: true,
  });
  for (const [label, amount] of [
    ['Opening', '₹80.00'],
    ['Credit', '₹30.00'],
    ['Closing', '₹50.00'],
  ]) {
    const card = summary.locator('.report-kpi-card').filter({
      has: page.getByText(label, { exact: true }),
    });
    await expect(card).toHaveCount(1);
    await expect(card.getByText(amount, { exact: true })).toBeVisible();
  }
  const download = page.waitForEvent('download');
  await page
    .getByRole('button', { name: 'Export all rows (CSV)', exact: true })
    .click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('xl-billing-statement-2026-10-16.csv');
  const stream = await file.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  const csv = Buffer.concat(chunks).toString('utf8');
  expect(csv).toContain('3000');
  expect(csv).toContain(party.name);
  expect(csv).toContain('5000');
  await page.screenshot({
    path: testInfo.outputPath('party-statement.png'),
    fullPage: true,
  });
  await assertNoSeriousAccessibilityIssues(page);
});

test('unpaid invoice amendment keeps old printable revision and cancellation reserves its number', async ({
  page,
  request,
}, testInfo) => {
  const { party, items } = await seedMasters(request);
  const invoice = await backendCommand<Invoice>(request, 'create_invoice', {
    input: syntheticInvoice(party, items[0], 'qa-revision-gui'),
  });
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'New Sale', exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel('Party', { exact: true })).toBeFocused();
  await goToPage(page, 'Sale');
  await page
    .getByRole('button', {
      name: `Open invoice ${invoice.invoiceNumber}`,
      exact: true,
    })
    .click();
  await page.getByRole('button', { name: 'Edit Invoice', exact: true }).click();
  const amendment = page.getByRole('region', {
    name: 'Edit Invoice',
    exact: true,
  });
  await expect(
    amendment.getByRole('heading', { name: 'Edit Invoice', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('dialog', { name: 'Edit Invoice', exact: true }),
  ).toHaveCount(0);
  await expect(
    amendment.getByLabel('Reason for changes', { exact: true }),
  ).toBeFocused();
  await amendment.getByLabel('Qty 1', { exact: true }).fill('30');
  await assertNoSeriousAccessibilityIssues(page);
  await amendment
    .getByLabel('Reason for changes', { exact: true })
    .fill('Synthetic QA quantity correction');
  await amendment
    .getByRole('button', { name: 'Save Changes F8', exact: true })
    .click();
  await expect(amendment).not.toBeVisible();
  await expect(page.getByTestId('invoice-print')).toContainText('₹126.00');
  await page
    .getByRole('button', { name: 'Invoice History', exact: true })
    .click();
  const history = page.getByRole('dialog', {
    name: 'Invoice History',
    exact: true,
  });
  await history
    .getByRole('button', { name: 'View Version 1', exact: true })
    .click();
  await expect(history.getByTestId('invoice-print')).toContainText('₹105.00');
  await assertNoSeriousAccessibilityIssues(page);
  await page.screenshot({
    path: testInfo.outputPath('amendment-history.png'),
    fullPage: true,
  });
  await page.keyboard.press('Escape');
  await expect(
    page.getByRole('button', { name: 'Print old version 1', exact: true }),
  ).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  const printTarget = page
    .getByTestId('invoice-print')
    .filter({ visible: true });
  await expect(printTarget).toHaveCount(1);
  await expect(printTarget).toContainText('₹105.00');
  await expect(printTarget).not.toContainText('₹126.00');
  await page.pdf({
    path: testInfo.outputPath('original-revision-reprint.pdf'),
    preferCSSPageSize: true,
    printBackground: true,
  });
  await page.emulateMedia({ media: 'screen' });
  await page
    .getByRole('button', { name: 'Back to Latest Invoice', exact: true })
    .click();
  await expect(page.getByTestId('invoice-print')).toContainText('₹126.00');
  await page
    .getByRole('button', { name: 'Cancel invoice', exact: true })
    .click();
  const cancellation = page.getByRole('dialog', {
    name: 'Cancel this invoice?',
  });
  await assertNoSeriousAccessibilityIssues(page);
  await cancellation
    .getByLabel('Reason for cancellation', { exact: true })
    .fill('Synthetic QA cancellation');
  await cancellation
    .getByRole('button', { name: 'Confirm cancellation', exact: true })
    .click();
  await expect(cancellation).not.toBeVisible();
  const cancelledPreview = page.getByTestId('invoice-print');
  await expect(
    cancelledPreview.getByRole('heading', {
      name: 'CANCELLED INVOICE',
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    cancelledPreview.getByText('Revision 3', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Edit Invoice', exact: true }),
  ).toBeDisabled();
  await request.post('/__test/restart');
  await page.reload();
  await expect(
    page.getByRole('heading', { name: 'New Sale', exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel('Party', { exact: true })).toBeFocused();
  await goToPage(page, 'Sale');
  const cancelledRow = page.getByRole('row').filter({
    has: page.getByRole('button', {
      name: `Open invoice ${invoice.invoiceNumber}`,
      exact: true,
    }),
  });
  await expect(
    cancelledRow.getByText('Cancelled', { exact: true }),
  ).toBeVisible();
  await expect(
    cancelledRow.getByText('No amount due', { exact: true }),
  ).toBeVisible();
  await page
    .getByRole('button', {
      name: `Open invoice ${invoice.invoiceNumber}`,
      exact: true,
    })
    .click();
  await expect(page.getByTestId('invoice-print')).toContainText(
    'CANCELLED INVOICE',
  );
  await expect(page.getByTestId('invoice-print')).toContainText(
    'Original balance',
  );
  await expect(page.getByTestId('invoice-print')).not.toContainText(
    'Balance due',
  );
  await expect(page.getByTestId('invoice-print')).toContainText(
    'no amount is due',
  );
  await page.emulateMedia({ media: 'print' });
  await page.pdf({
    path: testInfo.outputPath('cancelled-invoice-reprint.pdf'),
    preferCSSPageSize: true,
    printBackground: true,
  });
  await page.emulateMedia({ media: 'screen' });
  const cancelled = await backendCommand<Invoice>(request, 'get_invoice', {
    id: invoice.id,
  });
  expect(cancelled.status).toBe('CANCELLED');
  expect(cancelled.invoiceNumber).toBe(invoice.invoiceNumber);
  const next = await backendCommand<Invoice>(request, 'create_invoice', {
    input: syntheticInvoice(party, items[0], 'qa-revision-next'),
  });
  expect(next.invoiceNumber).toMatch(/000002$/);
});

test('Settings verifies backup, refuses an occupied restore target and restores a separate synthetic profile', async ({
  page,
  request,
}, testInfo) => {
  const directory = await mkdtemp(join(tmpdir(), 'xl-qa-backup-'));
  try {
    const { party, items } = await seedMasters(request);
    const invoice = await backendCommand<Invoice>(request, 'create_invoice', {
      input: syntheticInvoice(party, items[0], 'qa-backup-gui'),
    });
    let selectedFolder = directory;
    // Simulate only the OS picker; verification and recovery use real Rust.
    await page.route('**/__test/command', async (route) => {
      const data: { command: string } = route.request().postDataJSON();
      if (data.command === 'select_backup_folder')
        await route.fulfill({ json: { result: selectedFolder } });
      else await route.continue();
    });
    await page.goto('/');
    await expect(
      page.getByRole('heading', { name: 'New Sale', exact: true }),
    ).toBeVisible();
    await expect(page.getByLabel('Party', { exact: true })).toBeFocused();
    await goToPage(page, 'Settings');
    const backup = page.getByRole('region', { name: 'Backup & Restore' });
    await backup
      .getByRole('button', { name: 'Backup Now', exact: true })
      .click();
    await expect(backup.getByRole('status')).toContainText(
      'Backup saved and checked',
    );
    const backupDirectory = await backup
      .locator('.backup-last-success .path-text')
      .innerText();
    expect(await realpath(dirname(backupDirectory))).toBe(
      await realpath(directory),
    );
    const originalManifest = await readFile(
      join(backupDirectory, 'manifest.json'),
      'utf8',
    );
    const manifest = JSON.parse(originalManifest) as BackupManifest;
    const backupBytes = await readFile(
      join(backupDirectory, 'xl-billing-test-profile.sqlite3'),
    );
    expect(manifest.schemaVersion).toBe(17);
    expect(manifest.databaseSha256).toMatch(/^[a-f0-9]{64}$/);
    expect(createHash('sha256').update(backupBytes).digest('hex')).toBe(
      manifest.databaseSha256,
    );
    const health = await backendCommand<Health>(request, 'health');
    const sourceBytes = await readFile(health.databasePath);
    const original = await backendCommand<Bootstrap>(request, 'bootstrap');
    // The simplified GUI generates fresh destinations. Retained exact-path
    // diagnostic APIs must still refuse occupied paths without overwriting them.
    const sentinel = join(directory, 'keep.txt');
    await writeFile(sentinel, 'Synthetic occupied-target sentinel');
    const refusedRestore = await request.post('/__test/command', {
      data: {
        command: 'restore_backup',
        args: {
          backupDirectory,
          destinationDirectory: directory,
          confirmation: 'RESTORE TO NEW TEST PROFILE',
        },
      },
    });
    expect(refusedRestore.status()).toBe(400);
    expect(((await refusedRestore.json()) as { error: string }).error).toMatch(
      /exist|new|empty/i,
    );
    const refusedOverwrite = await request.post('/__test/command', {
      data: {
        command: 'create_backup',
        args: { destinationDirectory: backupDirectory },
      },
    });
    expect(refusedOverwrite.status()).toBe(400);
    expect(
      ((await refusedOverwrite.json()) as { error: string }).error,
    ).toMatch(/exist|new|empty/i);
    expect(await readFile(sentinel, 'utf8')).toBe(
      'Synthetic occupied-target sentinel',
    );

    selectedFolder = backupDirectory;
    await backup
      .getByRole('button', { name: 'Choose Backup', exact: true })
      .click();
    await expect(
      backup.getByText('Backup is ready to restore', { exact: true }),
    ).toBeVisible();
    const restore = backup.getByRole('button', {
      name: 'Restore Backup',
      exact: true,
    });
    await expect(restore).toBeDisabled();
    await backup
      .getByRole('checkbox', {
        name: /I understand this opens a separate saved copy/,
      })
      .check();
    await restore.click();
    await expect(backup.getByRole('status')).toContainText(
      'Backup restored safely. Your current data is unchanged.',
    );
    const restored = backup.getByRole('complementary', {
      name: 'Restored workspace',
    });
    await expect(
      restored.getByRole('button', { name: 'Open Restored Data', exact: true }),
    ).toBeVisible();
    const restoredDirectory = await restored.locator('.path-text').innerText();
    expect(await realpath(dirname(restoredDirectory))).toBe(
      await realpath(join(dirname(health.databasePath), 'restored-workspaces')),
    );
    expect(await realpath(restoredDirectory)).not.toBe(
      await realpath(backupDirectory),
    );
    const restoredManifest = JSON.parse(
      await readFile(join(restoredDirectory, 'manifest.json'), 'utf8'),
    ) as BackupManifest;
    expect(restoredManifest).toEqual(manifest);
    expect(
      await readFile(
        join(restoredDirectory, 'xl-billing-test-profile.sqlite3'),
      ),
    ).toEqual(backupBytes);
    expect(await readFile(health.databasePath)).toEqual(sourceBytes);
    expect(await readFile(join(backupDirectory, 'manifest.json'), 'utf8')).toBe(
      originalManifest,
    );
    expect(
      await readFile(join(backupDirectory, 'xl-billing-test-profile.sqlite3')),
    ).toEqual(backupBytes);
    expect(await backendCommand<Bootstrap>(request, 'bootstrap')).toEqual(
      original,
    );
    expect(
      await backendCommand<Invoice>(request, 'get_invoice', { id: invoice.id }),
    ).toEqual(invoice);
    await assertNoSeriousAccessibilityIssues(page);
    await page.screenshot({
      path: testInfo.outputPath('backup-restore-settings.png'),
      fullPage: true,
    });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('Owner backup workflow uses selected folders, preserves cancellation and creates isolated recovery', async ({
  page,
  request,
}, testInfo) => {
  const directory = await mkdtemp(join(tmpdir(), 'xl-owner-backup-'));
  try {
    const { party, items } = await seedMasters(request);
    const invoice = await backendCommand<Invoice>(request, 'create_invoice', {
      input: syntheticInvoice(party, items[0], 'owner-backup-workflow'),
    });
    let selectedFolder: string | null = directory;
    let pickerCalls = 0;
    // Only the OS picker is simulated in a browser. All backup and restore
    // operations below go through the actual Rust service and SQLite.
    await page.route('**/__test/command', async (route) => {
      const data: { command: string } = route.request().postDataJSON();
      if (data.command === 'select_backup_folder') {
        pickerCalls += 1;
        await route.fulfill({ json: { result: selectedFolder } });
      } else await route.continue();
    });
    await page.goto('/');
    await goToPage(page, 'Settings');
    const backup = page.getByRole('region', { name: 'Backup & Restore' });
    const create = backup.getByRole('button', {
      name: 'Backup Now',
      exact: true,
    });
    await create.click();
    await expect(backup.getByRole('status')).toContainText(
      'Backup saved and checked',
    );
    const lastBackup = backup.locator('.backup-last-success .path-text');
    const first = await lastBackup.innerText();
    expect(first).toContain('XL-Billing-Backup-');
    expect(pickerCalls).toBe(1);
    const originalManifest = await readFile(
      join(first, 'manifest.json'),
      'utf8',
    );
    const originalBackupBytes = await readFile(
      join(first, 'xl-billing-test-profile.sqlite3'),
    );
    expect((JSON.parse(originalManifest) as BackupManifest).schemaVersion).toBe(
      17,
    );
    await create.click();
    await expect(backup.getByRole('status')).toContainText(
      'Backup saved and checked',
    );
    await expect(lastBackup).not.toHaveText(first);
    const second = await lastBackup.innerText();
    expect(second).not.toEqual(first);
    expect(pickerCalls).toBe(1);
    const health = await backendCommand<Health>(request, 'health');
    const sourceBytes = await readFile(health.databasePath);
    const original = await backendCommand<Bootstrap>(request, 'bootstrap');
    selectedFolder = first;
    const browse = backup.getByRole('button', {
      name: 'Choose Backup',
      exact: true,
    });
    await browse.click();
    const preview = backup.getByLabel('Verified backup details', {
      exact: true,
    });
    await expect(
      preview.getByText('Backup is ready to restore', { exact: true }),
    ).toBeVisible();
    await expect(preview.locator('.path-text')).toHaveText(first);
    const confirmation = backup.getByRole('checkbox', {
      name: /I understand this opens a separate saved copy/,
    });
    await confirmation.check();
    selectedFolder = null;
    await browse.focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => pickerCalls).toBe(3);
    await expect(backup).toHaveAttribute('aria-busy', 'false');
    await expect(preview.locator('.path-text')).toHaveText(first);
    await expect(confirmation).toBeChecked();
    await expect(
      preview.getByText('Backup is ready to restore', { exact: true }),
    ).toBeVisible();
    const corrupt = join(directory, 'corrupt-copy');
    await cp(first, corrupt, {
      recursive: true,
      errorOnExist: true,
      force: false,
    });
    await writeFile(
      join(corrupt, 'xl-billing-test-profile.sqlite3'),
      'Synthetic corrupted backup',
    );
    selectedFolder = corrupt;
    await browse.click();
    await expect(backup.getByRole('alert')).toContainText(
      /checksum|size mismatch/i,
    );
    await expect(preview).toHaveCount(0);
    await expect(
      backup.getByRole('button', { name: 'Restore Backup', exact: true }),
    ).toHaveCount(0);
    selectedFolder = first;
    await browse.click();
    await expect(
      preview.getByText('Backup is ready to restore', { exact: true }),
    ).toBeVisible();
    const restore = backup.getByRole('button', {
      name: 'Restore Backup',
      exact: true,
    });
    await expect(restore).toBeDisabled();
    await expect(confirmation).not.toBeChecked();
    await confirmation.check();
    await restore.click();
    await expect(backup.getByRole('status')).toContainText(
      'Backup restored safely. Your current data is unchanged.',
    );
    const instructions = backup.getByRole('complementary', {
      name: 'Restored workspace',
    });
    await expect(instructions).toContainText('XL-Billing-Restored-Test-');
    await expect(
      instructions.getByRole('button', {
        name: 'Open Restored Data',
        exact: true,
      }),
    ).toBeVisible();
    const restoredDirectory = await instructions
      .locator('.path-text')
      .innerText();
    expect(await realpath(dirname(restoredDirectory))).toBe(
      await realpath(join(dirname(health.databasePath), 'restored-workspaces')),
    );
    const restoredPreview = await backendCommand<BackupPreview>(
      request,
      'preview_backup',
      { backupDirectory: restoredDirectory },
    );
    expect(restoredPreview.invoiceCount).toBe(1);
    expect(restoredPreview.manifest).toEqual(JSON.parse(originalManifest));
    expect(
      await readFile(
        join(restoredDirectory, 'xl-billing-test-profile.sqlite3'),
      ),
    ).toEqual(originalBackupBytes);
    expect(await readFile(join(first, 'manifest.json'), 'utf8')).toEqual(
      originalManifest,
    );
    expect(
      await readFile(join(first, 'xl-billing-test-profile.sqlite3')),
    ).toEqual(originalBackupBytes);
    expect(await readFile(health.databasePath)).toEqual(sourceBytes);
    expect(await backendCommand<Bootstrap>(request, 'bootstrap')).toEqual(
      original,
    );
    expect(
      await backendCommand<Invoice>(request, 'get_invoice', { id: invoice.id }),
    ).toEqual(invoice);
    for (const size of [
      { width: 1366, height: 768 },
      { width: 1024, height: 768 },
    ]) {
      await page.setViewportSize(size);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await assertNoSeriousAccessibilityIssues(page);
      await page.screenshot({
        path: testInfo.outputPath(`owner-backup-${size.width}.png`),
        fullPage: true,
      });
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
