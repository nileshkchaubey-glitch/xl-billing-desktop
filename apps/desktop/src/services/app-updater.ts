import type {
  AppUpdateService,
  BillingApi,
} from '../../../../packages/contracts';

type BackupApi = Pick<
  BillingApi,
  'backupStatus' | 'selectBackupFolder' | 'createManualBackup'
>;

export interface UpdateSource {
  version: string;
  body?: string | null;
  downloadAndInstall: () => Promise<void>;
}

/**
 * Real app updates through the signed Tauri updater. The update file is
 * verified against the public key in tauri.conf.json before it runs.
 * A checked backup is always saved first; if that fails, nothing is installed.
 */
export function createAppUpdateService(
  api: BackupApi,
  find: () => Promise<UpdateSource | null>,
): AppUpdateService {
  let pending: UpdateSource | null = null;
  return {
    async check() {
      pending = await find();
      return pending
        ? { version: pending.version, notes: pending.body ?? null }
        : null;
    },
    async install(onStep) {
      const update = pending ?? (await find());
      if (!update) throw new Error('No update is available.');
      onStep('Saving a backup first…');
      const status = await api.backupStatus();
      const folder =
        status.destination ??
        (await api.selectBackupFolder('BACKUP_DESTINATION'));
      if (!folder) {
        throw new Error(
          'Choose a backup folder first. The update was not installed.',
        );
      }
      await api.createManualBackup(folder);
      onStep('Backup saved. Downloading and checking the update…');
      await update.downloadAndInstall();
      onStep('Installing. The app will close and open again.');
    },
  };
}
