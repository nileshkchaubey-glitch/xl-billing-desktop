import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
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

test('offline Settings retains local backup, encrypted restore and CSV', () => {
  const settings = readFileSync(
    'apps/desktop/src/features/settings/Settings.tsx',
    'utf8',
  );
  assert.match(settings, /<LocalBackup/);
  assert.match(settings, /<EncryptedRestore/);
  assert.match(settings, /<MasterCsvExchange/);
  assert.match(
    readFileSync('apps/desktop/src/app/App.tsx', 'utf8'),
    /<BusinessSetup[\s\S]*?recovery=\{\s*<EncryptedRestore/,
  );
});

test('encrypted recovery is registered on Windows while acceptance printing remains test-only', () => {
  const source = readFileSync('apps/desktop/src-tauri/src/commands.rs', 'utf8');
  const start = source.indexOf('let builder = builder.invoke_handler');
  assert.ok(start >= 0, 'explicit Tauri IPC registration is required');
  const handler = source.slice(start);
  assert.match(handler, /#\[cfg\(windows\)\]\s*select_encrypted_backup,/);
  assert.match(handler, /#\[cfg\(windows\)\]\s*restore_encrypted_backup,/);
  assert.match(
    handler,
    /#\[cfg\(all\(windows, feature = "test-support"\)\)\]\s*acceptance_print_to_pdf/,
  );
  assert.match(handler, /export_visible_pdf/);
  assert.match(handler, /create_manual_backup/);
  assert.match(handler, /restore_backup_copy/);
});

test('provider integration stays removed and the retained credential operation only deletes the legacy entry', () => {
  const roots = [
    'apps/desktop/src',
    'apps/desktop/src-tauri/src',
    'packages/contracts',
  ];
  const retiredIntegration =
    /google[_ -]?drive|googleapis|manual[_ -]drive|drive[_-]backup|oauth|winhttp|CredReadW|CredWriteW/i;
  const cleanupPath = 'apps/desktop/src-tauri/src/legacy_credential_cleanup.rs';
  const target = 'XL-Billing-Desktop.Google-Drive.OAuth.v1';
  for (const root of roots) {
    for (const entry of readdirSync(root, {
      recursive: true,
      withFileTypes: true,
    })) {
      if (!entry.isFile() || !/\.(?:css|rs|tsx?)$/.test(entry.name)) continue;
      const path = join(entry.parentPath, entry.name).replaceAll('\\', '/');
      let source = readFileSync(path, 'utf8');
      if (path === cleanupPath) {
        assert.ok(source.includes(target), 'the legacy target must stay exact');
        assert.match(
          source,
          /CredDeleteW\(\s*w!\("[^"]+"\),\s*CRED_TYPE_GENERIC,/,
        );
        source = source.replace(target, '');
      } else {
        assert.doesNotMatch(source, /CredDeleteW/);
      }
      assert.doesNotMatch(source, retiredIntegration, path);
    }
  }
  const features = readFileSync('apps/desktop/src-tauri/Cargo.toml', 'utf8');
  assert.doesNotMatch(features, retiredIntegration);
});

test('OneDrive backup stays in the native file and metadata boundary', () => {
  const files = [
    'apps/desktop/src-tauri/src/application/cloud_backup.rs',
    'apps/desktop/src-tauri/src/infrastructure/cloud_sync_windows.rs',
  ].map((path) => readFileSync(path, 'utf8'));
  for (const source of files) {
    assert.doesNotMatch(
      source,
      /https?:\/\/|WinHttp|graph\.microsoft|reqwest|CredRead/i,
    );
  }
  assert.match(files[1], /CfGetPlaceholderStateFromAttributeTag/);
  assert.match(files[1], /FILE_FLAG_OPEN_REPARSE_POINT/);
});
