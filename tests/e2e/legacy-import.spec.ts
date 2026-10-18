import { expect, test } from '@playwright/test';
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Bootstrap } from '../../packages/contracts';
import { buildLegacySyntheticBackup } from '../fixtures/legacy-synthetic';
import {
  assertNoSeriousAccessibilityIssues,
  backendCommand,
  seedMasters,
} from './helpers';

test.beforeEach(async ({ page, request }) => {
  expect((await request.post('/__test/reset')).ok()).toBe(true);
  await page.clock.setFixedTime(new Date('2026-10-17T06:00:00Z'));
});

test('sparse private-v1 export preserves orphan Items and requires verified Party choices before importing', async ({
  page,
  request,
}, testInfo) => {
  const folder = await mkdtemp(join(tmpdir(), 'xl-synthetic-compatibility-'));
  try {
    const sourcePath = join(folder, 'synthetic-sparse-export.json');
    const sourceText = buildLegacySyntheticBackup({ sparseUnresolved: true });
    await writeFile(sourcePath, sourceText, 'utf8');
    await page.goto('/');
    await page
      .getByRole('button', {
        name: 'Import Existing Data',
        exact: true,
      })
      .click();
    const original = await backendCommand<Bootstrap>(request, 'bootstrap');
    await page.getByLabel(/^Legacy JSON file/).fill(sourcePath);
    const validate = page.getByRole('button', {
      name: 'Validate and preview import',
      exact: true,
    });
    const importButton = page.getByRole('button', {
      name: 'Import into new profile',
      exact: true,
    });
    await validate.click();
    await expect(
      page.getByText(
        'Optional legacy collection purchases is absent; treated as empty. No records were invented.',
      ),
    ).toBeVisible();
    await expect(
      page.getByText(
        'Optional legacy collection retail is absent; treated as empty. No records were invented.',
      ),
    ).toBeVisible();
    await page
      .getByRole('checkbox', {
        name: /I have reconciled and approve only genuine independent opening debt/,
      })
      .check();
    const orphan = page.getByLabel('Party for OLD-orphan (orphan)');
    const nameOnly = page.getByLabel('Party for OLD-name-only (name-only)');
    await expect(orphan).toHaveValue('');
    await expect(nameOnly).toHaveValue('');
    await page.getByLabel(/^Import destination folder/).fill(folder);
    await page
      .getByLabel(/^Import confirmation/)
      .fill('IMPORT INTO NEW PROFILE');
    await expect(importButton).toBeDisabled();
    await orphan.selectOption('p1');
    await validate.click();
    await expect(
      page.getByText('Resolve import errors', { exact: true }),
    ).toBeVisible();
    await expect(importButton).toBeDisabled();
    await nameOnly.selectOption('p1');
    await expect(importButton).toBeDisabled();
    await validate.click();
    await expect(
      page.getByText('Source validation passed', { exact: true }),
    ).toBeVisible();
    const preview = page.getByLabel('Legacy import preview', { exact: true });
    await expect(
      preview.getByRole('row').filter({ hasText: 'Synthetic Legacy Customer' }),
    ).toContainText('₹20,000.00');
    await expect(preview).toContainText(
      'unresolved Item references retained in the read-only snapshot',
    );
    await assertNoSeriousAccessibilityIssues(page);
    await page.screenshot({
      path: testInfo.outputPath('synthetic-mapping-preview.png'),
      fullPage: true,
    });
    await page
      .getByLabel(/^Import confirmation/)
      .fill('IMPORT INTO NEW PROFILE');
    await importButton.click();
    await expect(
      page.getByRole('complementary', { name: 'Open imported profile' }),
    ).toContainText('Independent opening debt: ₹20,000.00');
    expect(await backendCommand<Bootstrap>(request, 'bootstrap')).toEqual(
      original,
    );
    expect(await readFile(sourcePath, 'utf8')).toBe(sourceText);
    const children = await readdir(folder);
    expect(
      children.filter((name) => name.startsWith('XL-Billing-Imported-Test-')),
    ).toHaveLength(1);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test('first-run import previews independent synthetic JSON, cancels selection safely and creates only a separate profile', async ({
  page,
  request,
}, testInfo) => {
  const folder = await mkdtemp(join(tmpdir(), 'xl-synthetic-import-gui-'));
  try {
    const sourcePath = join(folder, 'fictional-private-backup.json');
    const destination = join(folder, 'new-profiles');
    const sourceText = buildLegacySyntheticBackup();
    await writeFile(sourcePath, sourceText, 'utf8');
    await mkdir(destination);
    await page.goto('/');
    await page
      .getByRole('button', {
        name: 'Import Existing Data',
        exact: true,
      })
      .click();
    const original = await backendCommand<Bootstrap>(request, 'bootstrap');
    expect(original.business).toBeNull();
    const source = page.getByLabel(/^Legacy JSON file/);
    const cutoff = page.getByLabel(/^Migration cutoff date/);
    const previewButton = page.getByRole('button', {
      name: 'Validate and preview import',
      exact: true,
    });
    const importButton = page.getByRole('button', {
      name: 'Import into new profile',
      exact: true,
    });
    await expect(importButton).toBeDisabled();
    await source.fill(sourcePath);
    await previewButton.click();
    await expect(
      page.getByText('Resolve import errors', { exact: true }),
    ).toBeVisible();
    await expect(importButton).toBeDisabled();
    await page
      .getByRole('checkbox', {
        name: /I have reconciled and approve only genuine independent opening debt/,
      })
      .check();
    await previewButton.click();
    await expect(
      page.getByText('Source validation passed', { exact: true }),
    ).toBeVisible();
    const preview = page.locator('[aria-label="Legacy import preview"]');
    await expect(preview).toContainText('Synthetic Migration Shop');
    await expect(preview).toContainText('₹20,000.00');
    await expect(
      preview.getByRole('row').filter({ hasText: 'Synthetic Legacy Customer' }),
    ).toContainText('₹20,000.00');
    await page.getByLabel(/^Import destination folder/).fill(destination);
    await page
      .getByLabel(/^Import confirmation/)
      .fill('IMPORT INTO NEW PROFILE');
    await expect(importButton).toBeEnabled();
    // The bridge returns cancellation; this does not establish native dialog behavior.
    await page
      .getByRole('button', { name: 'Browse for legacy JSON', exact: true })
      .click();
    await expect(source).toHaveValue(sourcePath);
    await expect(importButton).toBeEnabled();
    await cutoff.fill('2026-10-16');
    await expect(
      page.getByText('Source validation passed', { exact: true }),
    ).toHaveCount(0);
    await expect(importButton).toBeDisabled();
    await expect(page.getByLabel(/^Import confirmation/)).toHaveValue('');
    await previewButton.click();
    await expect(
      page.getByText('Resolve import errors', { exact: true }),
    ).toBeVisible();
    await page
      .getByRole('checkbox', {
        name: /I have reconciled and approve only genuine independent opening debt/,
      })
      .check();
    await previewButton.click();
    await expect(
      page.getByText('Source validation passed', { exact: true }),
    ).toBeVisible();
    await page
      .getByLabel(/^Import confirmation/)
      .fill('IMPORT INTO NEW PROFILE');
    await assertNoSeriousAccessibilityIssues(page);
    await importButton.click();
    const completed = page.getByRole('complementary', {
      name: 'Open imported profile',
    });
    await expect(completed).toContainText('Import verified in a new profile');
    await expect(completed).toContainText(
      'Parties: 1; Items: 1; Invoices: 0; Receipts: 0; Provenance records: 3; Independent opening debt: ₹20,000.00.',
    );
    await expect(completed).not.toContainText('--imported-profile');
    await expect(completed).toContainText(
      'No command line or shortcut editing is required.',
    );
    await expect(importButton).toBeDisabled();
    expect(await backendCommand<Bootstrap>(request, 'bootstrap')).toEqual(
      original,
    );
    expect(await readFile(sourcePath, 'utf8')).toBe(sourceText);
    const children = await readdir(destination);
    expect(children).toHaveLength(1);
    expect(children[0]).toMatch(/^XL-Billing-Imported-Test-/);
    const marker: unknown = JSON.parse(
      await readFile(
        join(destination, children[0], 'xl-imported-profile.json'),
        'utf8',
      ),
    );
    expect(marker).toMatchObject({ formatVersion: 1, syntheticOnly: true });
    await page.screenshot({
      path: testInfo.outputPath('synthetic-import-completed.png'),
      fullPage: true,
    });
    expect((await request.post('/__test/restart')).ok()).toBe(true);
    await page.reload();
    await expect(
      page.getByLabel('Business name', { exact: true }),
    ).toBeVisible();
    expect(await backendCommand<Bootstrap>(request, 'bootstrap')).toEqual(
      original,
    );
  } finally {
    // This exact directory was created above solely for fictional test data.
    await rm(folder, { recursive: true, force: true });
  }
});

test('checksum failure blocks import and leaves an existing synthetic workspace untouched', async ({
  page,
  request,
}) => {
  const folder = await mkdtemp(
    join(tmpdir(), 'xl-synthetic-invalid-import-gui-'),
  );
  try {
    await seedMasters(request);
    const sourcePath = join(folder, 'fictional-damaged-backup.json');
    const damaged = buildLegacySyntheticBackup().replace(
      'Synthetic Migration Shop',
      'Synthetic Tampered Shop',
    );
    await writeFile(sourcePath, damaged, 'utf8');
    await page.goto('/');
    await page
      .getByRole('button', { name: 'Import Existing Data', exact: true })
      .click();
    const original = await backendCommand<Bootstrap>(request, 'bootstrap');
    await page.getByLabel(/^Legacy JSON file/).fill(sourcePath);
    await page.getByLabel(/^Import destination folder/).fill(folder);
    await page
      .getByLabel(/^Import confirmation/)
      .fill('IMPORT INTO NEW PROFILE');
    await page
      .getByRole('button', { name: 'Validate and preview import', exact: true })
      .click();
    await expect(page.getByRole('alert')).toContainText(/checksum/i);
    await expect(
      page.getByRole('button', {
        name: 'Import into new profile',
        exact: true,
      }),
    ).toBeDisabled();
    expect(await backendCommand<Bootstrap>(request, 'bootstrap')).toEqual(
      original,
    );
    expect(await readdir(folder)).toEqual(['fictional-damaged-backup.json']);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});
