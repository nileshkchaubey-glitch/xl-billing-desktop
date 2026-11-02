// Opt in only for a separately approved native manual-drive-backup build.
export const MANUAL_DRIVE_BACKUP_ENABLED =
  import.meta.env.VITE_ENABLE_MANUAL_DRIVE_BACKUP === 'true';
