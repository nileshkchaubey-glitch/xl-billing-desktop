import { expect, it } from 'vitest';
import { isBackupFolderMissing } from './backupErrors';

it('recognises only the missing backup folder error', () => {
  expect(
    isBackupFolderMissing(
      'Backup folder not found: D:\\Backups. Choose a folder in Settings → Backup & Restore, then try again.',
    ),
  ).toBe(true);
  expect(
    isBackupFolderMissing(
      'Choose an existing destination folder that you can write to',
    ),
  ).toBe(false);
  expect(isBackupFolderMissing('Disk full')).toBe(false);
  expect(isBackupFolderMissing(null)).toBe(false);
});
