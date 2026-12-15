/**
 * Start of the error the backup service gives when the saved backup folder
 * is gone (deleted folder, removed pendrive). Keep in step with
 * `BACKUP_FOLDER_MISSING` in `src-tauri/src/application/backups.rs`.
 */
export const BACKUP_FOLDER_MISSING = 'Backup folder not found:';

export function isBackupFolderMissing(message: string | null): boolean {
  return !!message?.startsWith(BACKUP_FOLDER_MISSING);
}
