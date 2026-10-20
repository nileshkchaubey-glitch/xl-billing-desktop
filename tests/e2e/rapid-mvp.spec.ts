import { expect, test } from '@playwright/test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import type { Invoice, PaymentPage } from '../../packages/contracts';
import {
  assertNoSeriousAccessibilityIssues,
  backendCommand,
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
  await page.getByRole('button', { name: 'Payment-In', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Payment-In', exact: true }),
  ).toBeVisible();
  await page.getByRole('combobox', { name: /^Party/ }).selectOption(party.id);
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
    'Allocations must exactly match',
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
  await page.getByRole('button', { name: 'Payment-In', exact: true }).click();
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
    page.getByRole('status').filter({ hasText: 'Receipt reversed' }),
  ).toBeVisible();
  await expect(
    page.getByRole('cell').filter({ hasText: /^REVERSED/ }),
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
  await page.getByRole('button', { name: 'Reports', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Reports & statements', exact: true }),
  ).toBeVisible();
  await page
    .getByRole('combobox', { name: /^Report/ })
    .selectOption('STATEMENT');
  await page.getByRole('combobox', { name: /^Party/ }).selectOption(party.id);
  await page.getByLabel('From date', { exact: true }).fill('2026-10-16');
  await page.getByLabel('To date', { exact: true }).fill('2026-10-16');
  await page.getByRole('button', { name: 'Run report', exact: true }).click();
  await expect(
    page.getByText('Opening: ₹80.00', { exact: true }),
  ).toBeVisible();
  await expect(page.getByText('Credit: ₹30.00', { exact: true })).toBeVisible();
  await expect(
    page.getByText('Closing: ₹50.00', { exact: true }),
  ).toBeVisible();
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
  await page.getByRole('button', { name: 'Sales', exact: true }).click();
  await page
    .getByRole('button', {
      name: `Open invoice ${invoice.invoiceNumber}`,
      exact: true,
    })
    .click();
  await page
    .getByRole('button', { name: 'Amend invoice', exact: true })
    .click();
  const amendment = page.getByRole('dialog', {
    name: 'Amend invoice',
    exact: true,
  });
  await amendment.getByLabel('Amend Qty 1', { exact: true }).fill('30');
  await assertNoSeriousAccessibilityIssues(page);
  await amendment
    .getByLabel('Reason for amendment', { exact: true })
    .fill('Synthetic QA quantity correction');
  await amendment
    .getByRole('button', { name: 'Save revision', exact: true })
    .click();
  await expect(amendment).not.toBeVisible();
  await expect(page.getByTestId('invoice-print')).toContainText('₹126.00');
  await page
    .getByRole('button', { name: 'Revision history', exact: true })
    .click();
  const history = page.getByRole('dialog', {
    name: 'Invoice revision history',
    exact: true,
  });
  await history
    .getByRole('button', { name: 'View revision 1', exact: true })
    .click();
  await expect(history.getByTestId('invoice-print')).toContainText('₹105.00');
  await assertNoSeriousAccessibilityIssues(page);
  await page.screenshot({
    path: testInfo.outputPath('amendment-history.png'),
    fullPage: true,
  });
  await page.keyboard.press('Escape');
  await expect(
    page.getByRole('button', { name: 'Print revision 1', exact: true }),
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
    format: 'A4',
    printBackground: true,
  });
  await page.emulateMedia({ media: 'screen' });
  await page
    .getByRole('button', { name: 'Return to latest revision', exact: true })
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
    page.getByRole('button', { name: 'Amend invoice', exact: true }),
  ).toBeDisabled();
  await request.post('/__test/restart');
  await page.reload();
  await expect(
    page.getByRole('heading', { name: 'New Sale', exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel('Party', { exact: true })).toBeFocused();
  await page.getByRole('button', { name: 'Sales', exact: true }).click();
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
    format: 'A4',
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
    await page.goto('/');
    await expect(
      page.getByRole('heading', { name: 'New Sale', exact: true }),
    ).toBeVisible();
    await expect(page.getByLabel('Party', { exact: true })).toBeFocused();
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page.getByLabel('Use exact backup path (advanced)').check();
    await page
      .getByLabel(/^New backup directory/)
      .fill(join(directory, 'backup'));
    await page
      .getByRole('button', { name: 'Create verified backup', exact: true })
      .click();
    await expect(page.getByRole('status')).toContainText(
      'Backup created and verified',
    );
    const manifest = JSON.parse(
      await readFile(join(directory, 'backup', 'manifest.json'), 'utf8'),
    ) as { schemaVersion: number; databaseSha256: string };
    expect(manifest.schemaVersion).toBe(5);
    expect(manifest.databaseSha256).toMatch(/^[a-f0-9]{64}$/);
    await page
      .getByRole('button', { name: 'Validate backup', exact: true })
      .click();
    await expect(page.getByRole('status')).toContainText(
      'foreign keys verified',
    );
    await page.getByLabel('Use exact restore path (advanced)').check();
    await page.getByLabel(/^New restore profile directory/).fill(directory);
    await page
      .getByLabel(/^Restore confirmation/)
      .fill('RESTORE TO NEW TEST PROFILE');
    await page
      .getByRole('button', { name: 'Restore to new test profile', exact: true })
      .click();
    await expect(page.getByRole('alert')).toContainText(/exist|new|empty/i);
    await page
      .getByLabel(/^New restore profile directory/)
      .fill(join(directory, 'restore'));
    await page
      .getByLabel(/^Restore confirmation/)
      .fill('RESTORE TO NEW TEST PROFILE');
    await page
      .getByRole('button', { name: 'Restore to new test profile', exact: true })
      .click();
    await expect(page.getByRole('status')).toContainText(
      'Restore verified in a new test profile',
    );
    await expect(page.getByLabel(/^Restore confirmation/)).toHaveValue('');
    const restoredManifest = JSON.parse(
      await readFile(join(directory, 'restore', 'manifest.json'), 'utf8'),
    ) as unknown;
    expect(restoredManifest).toEqual(manifest);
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
    // Only the OS picker is simulated in a browser. All backup and restore
    // operations below go through the actual Rust service and SQLite.
    await page.route('**/__test/command', async (route) => {
      const data: { command: string } = route.request().postDataJSON();
      if (data.command === 'select_backup_folder')
        await route.fulfill({ json: { result: selectedFolder } });
      else await route.continue();
    });
    await page.goto('/');
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page
      .getByRole('button', {
        name: 'Browse for backup destination',
        exact: true,
      })
      .click();
    await expect(page.getByLabel(/^Backup destination folder/)).toHaveValue(
      directory,
    );
    await page
      .getByRole('button', { name: 'Create verified backup', exact: true })
      .click();
    await expect(page.getByRole('status')).toContainText(
      'Backup created and verified',
    );
    const first = await page
      .getByLabel('Existing backup directory', { exact: true })
      .inputValue();
    expect(first).toContain('XL-Billing-Backup-');
    const originalManifest = await readFile(
      join(first, 'manifest.json'),
      'utf8',
    );
    await page
      .getByRole('button', { name: 'Create verified backup', exact: true })
      .click();
    await expect(page.getByRole('status')).toContainText(
      'Backup created and verified',
    );
    const second = await page
      .getByLabel('Existing backup directory', { exact: true })
      .inputValue();
    expect(second).not.toEqual(first);
    selectedFolder = first;
    await page
      .getByRole('button', { name: 'Browse for existing backup', exact: true })
      .click();
    await expect(
      page.getByText('Verification passed', { exact: true }),
    ).not.toBeVisible();
    await page
      .getByRole('button', { name: 'Validate backup', exact: true })
      .click();
    await expect(
      page.getByText('Verification passed', { exact: true }),
    ).toBeVisible();
    selectedFolder = null;
    const browse = page.getByRole('button', {
      name: 'Browse for existing backup',
      exact: true,
    });
    await browse.focus();
    await page.keyboard.press('Enter');
    await expect(
      page.getByLabel('Existing backup directory', { exact: true }),
    ).toHaveValue(first);
    await expect(
      page.getByText('Verification passed', { exact: true }),
    ).toBeVisible();
    selectedFolder = directory;
    await page
      .getByRole('button', {
        name: 'Browse for restore destination',
        exact: true,
      })
      .click();
    const restore = page.getByRole('button', {
      name: 'Restore to new test profile',
      exact: true,
    });
    await expect(restore).toBeDisabled();
    await page
      .getByLabel(/^Restore confirmation/)
      .fill('RESTORE TO NEW TEST PROFILE');
    await restore.click();
    await expect(page.getByRole('status')).toContainText(
      'Restore verified in a new test profile',
    );
    const instructions = page.getByRole('complementary', {
      name: 'Open restored test profile',
    });
    await expect(instructions).toContainText('XL-Billing-Restored-Test-');
    await expect(instructions).toContainText('--synthetic-profile');
    expect(await readFile(join(first, 'manifest.json'), 'utf8')).toEqual(
      originalManifest,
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
