import { useEffect, useRef, useState } from 'react';
import { Button, Input } from '../../components/FormControls';
import { Icon } from '../../components/Icon';
import type {
  BackupPreview,
  BackupResult,
  BackupStatus,
  BillingApi,
} from '../../../../../packages/contracts';
import { ErrorBanner, Field } from '../../components/ui';
import { errorMessage } from '../../lib/money';
import { BackupPath } from './BackupPath';
import { isBackupFolderMissing } from './backupErrors';
import { displayTime } from '../../lib/displayTime';

export function LocalBackup({
  api,
  onBusy,
  onWorkspaceOpened,
  onRestoreBackup,
}: {
  api: BillingApi;
  onBusy?: (busy: boolean) => void;
  onWorkspaceOpened?: () => void;
  onRestoreBackup?: () => void;
}) {
  const [status, setStatus] = useState<BackupStatus | null>(null);
  const [destination, setDestination] = useState('');
  const [backupPath, setBackupPath] = useState('');
  const [preview, setPreview] = useState<BackupPreview | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [restored, setRestored] = useState<BackupResult | null>(null);
  const [progress, setProgress] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const lock = useRef(false);
  const busy = !!progress;
  useEffect(() => {
    let active = true;
    api
      .backupStatus()
      .then((value) => {
        if (active) setStatus(value);
      })
      .catch((cause) => {
        if (active) setError(errorMessage(cause));
      });
    return () => {
      active = false;
    };
  }, [api]);
  async function perform(label: string, action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setProgress(label);
    setError(null);
    setMessage('');
    onBusy?.(true);
    try {
      await action();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      lock.current = false;
      setProgress('');
      onBusy?.(false);
    }
  }
  async function verify(path: string) {
    setPreview(null);
    setConfirmed(false);
    setRestored(null);
    const checked = await api.previewBackup(path);
    setPreview(checked);
    setMessage('Backup checked. Look at the details below, then restore it.');
  }
  function chooseFolder(afterChoice?: string) {
    void perform('Choosing your backup folder…', async () => {
      const selected = await api.selectBackupFolder('BACKUP_DESTINATION');
      if (!selected) return;
      setDestination(selected);
      if (afterChoice) setMessage(afterChoice);
    });
  }
  const location = destination || status?.destination || '';
  return (
    <section
      id="settings-backup"
      className="settings-box backup-card"
      aria-busy={busy}
      aria-labelledby="backup-heading"
    >
      <div className="settings-box-head">
        <div>
          <h2 id="backup-heading">Backup & Restore</h2>
          <p className="settings-note">
            Keep one copy on this PC and one away from it, for example on a USB
            drive.
          </p>
        </div>
        {onRestoreBackup && (
          <Button disabled={busy} onClick={onRestoreBackup}>
            <Icon name="import" /> Restore a Backup
          </Button>
        )}
      </div>
      <ErrorBanner
        message={
          error ??
          (status?.automaticStatus.startsWith(
            'Automatic startup backup failed:',
          )
            ? status.automaticStatus
            : null)
        }
      />
      {isBackupFolderMissing(error) && (
        <div className="settings-actions">
          <Button
            disabled={busy}
            onClick={() =>
              chooseFolder('Folder chosen. Click Backup Now to save a backup.')
            }
          >
            <Icon name="archive" /> Choose Backup Folder
          </Button>
        </div>
      )}
      <p className="backup-feedback" role="status" aria-live="polite">
        {progress || message}
      </p>
      <fieldset className="backup-part" disabled={busy}>
        <legend>Make a backup on this PC or a USB drive</legend>
        <div className="settings-actions">
          <Button
            kind="main"
            onClick={() => {
              void perform('Saving your backup safely…', async () => {
                const selected =
                  location ||
                  (await api.selectBackupFolder('BACKUP_DESTINATION'));
                if (!selected) return;
                const result = await api.createManualBackup(selected);
                setDestination('');
                setStatus({
                  destination: selected,
                  lastBackup: result,
                  automaticStatus:
                    status?.automaticStatus ??
                    'Check automatic backup status below.',
                });
                setMessage(
                  'Backup saved and checked. Next time, just click Backup Now.',
                );
              });
            }}
          >
            Backup Now
          </Button>
          <Button onClick={() => chooseFolder()}>Change Folder</Button>
        </div>
        <div className="backup-location">
          <p>Save backups in:</p>
          {location ? (
            <BackupPath path={location} label="backup destination" />
          ) : (
            <p className="settings-note">
              Choose a folder when you make your first backup.
            </p>
          )}
          {status && !status.lastBackup && (
            <p className="settings-note">
              No manual backup recorded. Save and verify a copy now.
            </p>
          )}
          {status?.lastBackup && (
            <div className="backup-last-success">
              <strong>
                <Icon name="check" /> Last backup saved safely
              </strong>
              <p>{displayTime(status.lastBackup.manifest.createdAt)}</p>
              <BackupPath
                path={status.lastBackup.directory}
                label="last backup folder"
              />
            </div>
          )}
        </div>
      </fieldset>
      <h3>Restore a saved backup</h3>
      <p className="settings-note">
        This makes a separate copy. The data you use now stays as it is.
      </p>
      <fieldset
        id="settings-local-restore"
        tabIndex={-1}
        className="backup-part"
        disabled={busy}
      >
        <legend>Local or USB folder</legend>
        <p className="settings-note">
          Choose the backup folder on this PC or a USB drive. You see what is
          inside before you restore it.
        </p>
        <Button
          onClick={() => {
            void perform('Checking the selected backup…', async () => {
              const selected = await api.selectBackupFolder('EXISTING_BACKUP');
              if (!selected) return;
              setBackupPath(selected);
              await verify(selected);
            });
          }}
        >
          Choose Backup
        </Button>
        {preview && (
          <div className="backup-verified" aria-label="Verified backup details">
            <strong>Backup is ready to restore</strong>
            <dl className="settings-facts">
              <div>
                <dt>Business</dt>
                <dd>{preview.business?.name ?? 'No business saved'}</dd>
              </div>
              <div>
                <dt>Backup date</dt>
                <dd>{displayTime(preview.manifest.createdAt)}</dd>
              </div>
              <div>
                <dt>Contains</dt>
                <dd>
                  {preview.invoiceCount} invoices · {preview.partyCount} Parties
                </dd>
              </div>
              <div>
                <dt>Folder</dt>
                <dd className="path-text">{preview.directory}</dd>
              </div>
            </dl>
            {!restored && (
              <>
                <label className="backup-option">
                  <input
                    type="checkbox"
                    checked={confirmed}
                    onChange={(event) => setConfirmed(event.target.checked)}
                  />
                  I understand this opens a separate saved copy. Keep my current
                  data safe and unchanged.
                </label>
                <Button
                  kind="main"
                  disabled={!confirmed}
                  onClick={() => {
                    void perform('Restoring a safe copy…', async () => {
                      const result = await api.restoreBackupCopy(
                        preview.directory,
                        preview.manifest.databaseSha256,
                        confirmed,
                      );
                      setRestored(result);
                      setConfirmed(false);
                      setMessage(
                        'Backup restored safely. Your current data is unchanged.',
                      );
                    });
                  }}
                >
                  Restore Backup
                </Button>
              </>
            )}
          </div>
        )}
        {restored && (
          <aside
            className="backup-verified backup-restored"
            aria-label="Restored workspace"
          >
            <h3>Your backup is restored</h3>
            <p className="path-text">{restored.directory}</p>
            <p>
              Press Open Restored Data to use it. After that the app opens this
              copy every time. Your old data and the backup stay safe.
            </p>
            <Button
              kind="main"
              onClick={() => {
                void perform('Opening your restored data…', async () => {
                  await api.openRestoredCopy(restored.directory);
                  onWorkspaceOpened?.();
                });
              }}
            >
              Open Restored Data
            </Button>
          </aside>
        )}
      </fieldset>
      <details className="backup-more">
        <summary>Technical Details</summary>
        <fieldset className="backup-more-fields" disabled={busy}>
          <p className="settings-note">
            The app also makes a safety backup when it starts. These copies stay
            until you delete them.
          </p>
          <p className="path-text">{status?.automaticStatus ?? 'Not known'}</p>
          <Button
            onClick={() => {
              void perform('Checking backup status…', async () =>
                setStatus(await api.backupStatus()),
              );
            }}
          >
            Check Backup Status
          </Button>
          <Field label="Backup location (advanced)">
            <Input
              value={destination}
              onChange={(event) => setDestination(event.target.value)}
            />
          </Field>
          <Field label="Backup folder (advanced)">
            <Input
              value={backupPath}
              onChange={(event) => {
                setBackupPath(event.target.value);
                setPreview(null);
                setConfirmed(false);
                setRestored(null);
              }}
            />
          </Field>
          <Button
            disabled={!backupPath.trim()}
            onClick={() => {
              void perform('Checking the selected backup…', () =>
                verify(backupPath),
              );
            }}
          >
            Verify selected backup
          </Button>
          {preview && (
            <p className="path-text">
              Data version {preview.manifest.schemaVersion} · SHA-256{' '}
              {preview.manifest.databaseSha256}
            </p>
          )}
        </fieldset>
      </details>
    </section>
  );
}
