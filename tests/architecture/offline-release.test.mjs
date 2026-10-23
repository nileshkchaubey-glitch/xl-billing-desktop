import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

test('offline release never exposes Google Drive in the Settings UI', () => {
  const source = readFileSync(
    'apps/desktop/src/features/settings/Settings.tsx',
    'utf8',
  );
  assert.doesNotMatch(
    source,
    /GoogleDriveConnection|GoogleDriveBackup|settings-cloud|Cloud · Later/,
  );
  assert.match(source, /<LocalBackup/);
  assert.match(source, /<MasterCsvExchange/);
});

test('production Tauri handler does not register Google OAuth or Drive backup IPC', () => {
  const source = readFileSync('apps/desktop/src-tauri/src/commands.rs', 'utf8');
  const begin = source.indexOf(
    '#[cfg(not(all(windows, feature = "test-support")))]',
  );
  const end = source.indexOf(
    '#[cfg(all(windows, feature = "test-support"))]\n    let builder',
    begin + 1,
  );
  assert.ok(
    begin >= 0 && end > begin,
    'production/test command separation must remain explicit',
  );
  const production = source.slice(begin, end);
  assert.doesNotMatch(
    production,
    /google_drive_(?:connect|check|status|disconnect|backup)/,
  );
  assert.match(production, /export_visible_pdf/);
  assert.match(production, /create_manual_backup/);
  assert.match(production, /restore_backup_copy/);
});
