import { expect, test, type APIRequestContext } from '@playwright/test';
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type {
  Bootstrap,
  LegacyImportInput,
  LegacyImportPreview,
  LegacyImportResult,
  LegacyPreviewInput,
} from '../../packages/contracts';
import { buildLegacySyntheticBackup } from '../fixtures/legacy-synthetic';
import {
  assertNoSeriousAccessibilityIssues,
  backendCommand,
  seedMasters,
} from './helpers';

// Import is retired from production navigation/IPC. These commands exist only
// in the synthetic test bridge; retain their financial and isolation coverage.
function isolatedImport(
  input: LegacyPreviewInput,
  preview: LegacyImportPreview,
  destinationParent: string,
): LegacyImportInput {
  return {
    ...input,
    sourceSha256: preview.sourceSha256,
    destinationParent,
    confirmation: 'IMPORT INTO NEW PROFILE',
    syntheticOnly: true,
  };
}

async function expectImportRejected(
  request: APIRequestContext,
  input: LegacyImportInput,
  error: RegExp,
) {
  const response = await request.post('/__test/command', {
    data: { command: 'import_legacy', args: { input } },
  });
  expect(response.status()).toBe(400);
  expect(((await response.json()) as { error: string }).error).toMatch(error);
}

test.beforeEach(async ({ page, request }) => {
  expect((await request.post('/__test/reset')).ok()).toBe(true);
  await page.clock.setFixedTime(new Date('2026-10-17T06:00:00Z'));
});

test('retired import UI stays absent while sparse synthetic diagnostics require explicit Party choices', async ({
  page,
  request,
}) => {
  const folder = await mkdtemp(join(tmpdir(), 'xl-synthetic-compatibility-'));
  try {
    const sourcePath = join(folder, 'synthetic-sparse-export.json');
    const sourceText = buildLegacySyntheticBackup({ sparseUnresolved: true });
    await writeFile(sourcePath, sourceText, 'utf8');
    await page.goto('/');
    await expect(
      page.getByLabel('Business name', { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Import Existing Data', exact: true }),
    ).toHaveCount(0);
    const original = await backendCommand<Bootstrap>(request, 'bootstrap');
    let input: LegacyPreviewInput = {
      sourcePath,
      cutoffDate: '2026-10-17',
      independentOpeningsApproved: true,
      partyMappings: {},
    };
    let preview = await backendCommand<LegacyImportPreview>(
      request,
      'preview_legacy_import',
      { input },
    );
    expect(preview.warnings).toEqual(
      expect.arrayContaining([
        'Optional legacy collection purchases is absent; treated as empty. No records were invented.',
        'Optional legacy collection retail is absent; treated as empty. No records were invented.',
      ]),
    );
    expect(preview.partyResolutions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          invoiceSourceId: 'orphan',
          mappedPartySourceId: null,
        }),
        expect.objectContaining({
          invoiceSourceId: 'name-only',
          mappedPartySourceId: null,
        }),
      ]),
    );
    expect(preview.errors.length).toBeGreaterThan(0);
    await expectImportRejected(
      request,
      isolatedImport(input, preview, folder),
      /mapping|financial/i,
    );
    input = { ...input, partyMappings: { orphan: 'p1' } };
    preview = await backendCommand<LegacyImportPreview>(
      request,
      'preview_legacy_import',
      { input },
    );
    expect(preview.errors.length).toBeGreaterThan(0);
    await expectImportRejected(
      request,
      isolatedImport(input, preview, folder),
      /mapping|financial/i,
    );
    input = {
      ...input,
      partyMappings: { orphan: 'p1', 'name-only': 'p1' },
    };
    preview = await backendCommand<LegacyImportPreview>(
      request,
      'preview_legacy_import',
      { input },
    );
    expect(preview.errors).toEqual([]);
    expect(preview.itemCount).toBe(1); // Missing source Item IDs never invent masters.
    expect(preview.parties).toContainEqual(
      expect.objectContaining({
        name: 'Synthetic Legacy Customer',
        openingPaise: '2000000',
      }),
    );
    const imported = await backendCommand<LegacyImportResult>(
      request,
      'import_legacy',
      { input: isolatedImport(input, preview, folder) },
    );
    expect(imported).toMatchObject({
      invoiceCount: 2,
      paymentCount: 2,
      itemCount: 1,
      openingTotalPaise: '2000000',
    });
    expect(await realpath(dirname(imported.directory))).toBe(
      await realpath(folder),
    );
    expect(await backendCommand<Bootstrap>(request, 'bootstrap')).toEqual(
      original,
    );
    expect(await readFile(sourcePath, 'utf8')).toBe(sourceText);
    expect(
      (await readdir(folder)).filter((name) =>
        name.startsWith('XL-Billing-Imported-Test-'),
      ),
    ).toHaveLength(1);
    await assertNoSeriousAccessibilityIssues(page);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test('synthetic import diagnostics preserve cancellation, explicit opening approval and isolated idempotent publication', async ({
  page,
  request,
}) => {
  const folder = await mkdtemp(join(tmpdir(), 'xl-synthetic-import-gui-'));
  try {
    const sourcePath = join(folder, 'fictional-private-backup.json');
    const destination = join(folder, 'new-profiles');
    const sourceText = buildLegacySyntheticBackup();
    await writeFile(sourcePath, sourceText, 'utf8');
    await mkdir(destination);
    await page.goto('/');
    await expect(
      page.getByLabel('Business name', { exact: true }),
    ).toBeVisible();
    const original = await backendCommand<Bootstrap>(request, 'bootstrap');
    expect(original.business).toBeNull();
    let input: LegacyPreviewInput = {
      sourcePath,
      cutoffDate: '2026-10-17',
      independentOpeningsApproved: false,
    };
    let preview = await backendCommand<LegacyImportPreview>(
      request,
      'preview_legacy_import',
      { input },
    );
    expect(preview.errors.join('\n')).toMatch(/independent.*opening/i);
    await expectImportRejected(
      request,
      isolatedImport(input, preview, destination),
      /financial|mapping/i,
    );
    input = { ...input, independentOpeningsApproved: true };
    preview = await backendCommand<LegacyImportPreview>(
      request,
      'preview_legacy_import',
      { input },
    );
    expect(preview.errors).toEqual([]);
    expect(preview.business.name).toBe('Synthetic Migration Shop');
    expect(preview.openingTotalPaise).toBe('2000000');
    // Diagnostic cancellation only; no native picker or retired GUI claim.
    expect(await backendCommand(request, 'select_legacy_backup')).toBeNull();
    expect(await readFile(sourcePath, 'utf8')).toBe(sourceText);
    expect(await backendCommand<Bootstrap>(request, 'bootstrap')).toEqual(
      original,
    );
    input = {
      ...input,
      cutoffDate: '2026-10-16',
      independentOpeningsApproved: false,
    };
    preview = await backendCommand<LegacyImportPreview>(
      request,
      'preview_legacy_import',
      { input },
    );
    expect(preview.errors.join('\n')).toMatch(/independent.*opening/i);
    await expectImportRejected(
      request,
      isolatedImport(input, preview, destination),
      /financial|mapping/i,
    );
    input = { ...input, independentOpeningsApproved: true };
    preview = await backendCommand<LegacyImportPreview>(
      request,
      'preview_legacy_import',
      { input },
    );
    expect(preview.errors).toEqual([]);
    const importInput = isolatedImport(input, preview, destination);
    const imported = await backendCommand<LegacyImportResult>(
      request,
      'import_legacy',
      { input: importInput },
    );
    expect(imported).toMatchObject({
      partyCount: 1,
      itemCount: 1,
      invoiceCount: 0,
      paymentCount: 0,
      archiveCount: 3,
      openingTotalPaise: '2000000',
    });
    expect(imported.executablePath).toBeUndefined();
    expect(await realpath(dirname(imported.directory))).toBe(
      await realpath(destination),
    );
    expect(
      await backendCommand<LegacyImportResult>(request, 'import_legacy', {
        input: importInput,
      }),
    ).toEqual(imported);
    expect(await backendCommand<Bootstrap>(request, 'bootstrap')).toEqual(
      original,
    );
    expect(await readFile(sourcePath, 'utf8')).toBe(sourceText);
    const children = await readdir(destination);
    expect(children).toHaveLength(1);
    expect(children[0]).toMatch(/^XL-Billing-Imported-Test-/);
    expect(
      JSON.parse(
        await readFile(
          join(imported.directory, 'xl-imported-profile.json'),
          'utf8',
        ),
      ),
    ).toMatchObject({
      formatVersion: 1,
      syntheticOnly: true,
      sourceSha256: preview.sourceSha256,
    });
    expect((await request.post('/__test/restart')).ok()).toBe(true);
    await page.reload();
    await expect(
      page.getByLabel('Business name', { exact: true }),
    ).toBeVisible();
    expect(await backendCommand<Bootstrap>(request, 'bootstrap')).toEqual(
      original,
    );
    await assertNoSeriousAccessibilityIssues(page);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test('checksum failure blocks synthetic import diagnostics and leaves the existing workspace untouched', async ({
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
    await expect(
      page.getByRole('heading', { name: 'New Sale', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Import Existing Data', exact: true }),
    ).toHaveCount(0);
    const original = await backendCommand<Bootstrap>(request, 'bootstrap');
    const input: LegacyImportInput = {
      sourcePath,
      cutoffDate: '2026-10-17',
      independentOpeningsApproved: true,
      sourceSha256: '0'.repeat(64),
      destinationParent: folder,
      confirmation: 'IMPORT INTO NEW PROFILE',
      syntheticOnly: true,
    };
    const response = await request.post('/__test/command', {
      data: {
        command: 'preview_legacy_import',
        args: {
          input: {
            sourcePath,
            cutoffDate: input.cutoffDate,
            independentOpeningsApproved: true,
          },
        },
      },
    });
    expect(response.status()).toBe(400);
    expect(((await response.json()) as { error: string }).error).toMatch(
      /checksum/i,
    );
    await expectImportRejected(request, input, /checksum/i);
    expect(await backendCommand<Bootstrap>(request, 'bootstrap')).toEqual(
      original,
    );
    expect(await readFile(sourcePath, 'utf8')).toBe(damaged);
    expect(await readdir(folder)).toEqual(['fictional-damaged-backup.json']);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});
