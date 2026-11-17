import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

test('retired JSON import has no production IPC or frontend API while historical reads remain registered', () => {
  const commands = readFileSync(
    'apps/desktop/src-tauri/src/commands.rs',
    'utf8',
  );
  const adapter = readFileSync(
    'apps/desktop/src/services/billing-api.ts',
    'utf8',
  );
  const contracts = readFileSync('packages/contracts/index.ts', 'utf8');
  const billingApi = contracts.slice(
    contracts.indexOf('export interface BillingApi'),
  );
  assert.ok(billingApi.startsWith('export interface BillingApi'));
  for (const name of [
    'select_legacy_backup',
    'preview_legacy_import',
    'import_legacy',
  ]) {
    assert.ok(!commands.includes(name), name + ' must not be a Tauri command');
    assert.ok(
      !adapter.includes(name),
      name + ' must not be invoked by the app',
    );
  }
  for (const name of [
    'selectLegacyBackup',
    'previewLegacyImport',
    'importLegacy',
  ]) {
    assert.ok(!billingApi.includes(name), name + ' must not be in BillingApi');
    assert.ok(
      !adapter.includes(name),
      name + ' must not be in the native adapter',
    );
  }
  const handler = commands.slice(
    commands.indexOf('let builder = builder.invoke_handler'),
  );
  for (const name of [
    'legacy_archive',
    'list_opening_receivables',
    'bootstrap',
    'get_invoice',
    'list_payments',
    'financial_report',
    'restore_backup_copy',
    'open_restored_copy',
  ])
    assert.ok(
      handler.includes('\n        ' + name + ','),
      name + ' must remain available',
    );
});

test('manual Drive Settings is opt-in while local backup and CSV remain available', () => {
  const source = readFileSync(
    'apps/desktop/src/features/settings/Settings.tsx',
    'utf8',
  );
  const flags = readFileSync('apps/desktop/src/lib/build-features.ts', 'utf8');
  assert.match(flags, /VITE_ENABLE_MANUAL_DRIVE_BACKUP === 'true'/);
  assert.match(source, /MANUAL_DRIVE_BACKUP_ENABLED/);
  assert.match(source, /\{MANUAL_DRIVE_BACKUP_ENABLED && \(/);
  assert.match(source, /<GoogleDriveConnection/);
  assert.match(source, /<GoogleDriveBackup/);
  assert.match(source, /<LocalBackup/);
  assert.match(source, /<MasterCsvExchange/);
});

test('encrypted Drive IPC is feature-gated and acceptance printing remains test-only', () => {
  const source = readFileSync('apps/desktop/src-tauri/src/commands.rs', 'utf8');
  const start = source.indexOf('let builder = builder.invoke_handler');
  assert.ok(start >= 0, 'explicit Tauri IPC registration is required');
  const handler = source.slice(start);
  const conditional =
    /#\[cfg\(all\(\s*windows,\s*any\(feature = "test-support", feature = "manual-drive-backup"\)\s*\)\)\]\s*$/;
  for (const name of [
    'select_encrypted_backup',
    'restore_encrypted_backup',
    'google_drive_backup',
    'google_drive_status',
    'google_drive_connect',
    'google_drive_check',
    'google_drive_disconnect',
  ]) {
    const index = handler.indexOf('\n        ' + name + ',');
    assert.ok(index >= 0, name + ' must be explicitly registered');
    assert.match(
      handler.slice(Math.max(0, index - 160), index),
      conditional,
      name,
    );
  }
  assert.match(
    handler,
    /#\[cfg\(all\(windows, feature = "test-support"\)\)\]\s*acceptance_print_to_pdf/,
  );
  assert.match(handler, /export_visible_pdf/);
  assert.match(handler, /create_manual_backup/);
  assert.match(handler, /restore_backup_copy/);
});
