import { useEffect, useRef, useState, type ReactNode } from 'react';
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

export function LocalBackup({
  api,
  onBusy,
  onWorkspaceOpened,
  onDriveBackup,
  onRestoreBackup,
  restoreContent,
}: {
  api: BillingApi;
  onBusy?: (busy: boolean) => void;
  onWorkspaceOpened?: () => void;
  onDriveBackup?: () => void;
  onRestoreBackup?: () => void;
  restoreContent?: ReactNode;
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
    setMessage('Backup checked. Review the details before restoring.');
  }
  const location = destination || status?.destination || '';
  return (
    <section
      id="settings-backup"
      className="card settings-card backup-card"
      aria-busy={busy}
      aria-labelledby="backup-heading"
    >
      <div className="backup-heading">
        <div>
          <h2 id="backup-heading">Backup & Restore</h2>
          <p className="muted">
            Keep a computer copy and a copy away from this device.
          </p>
        </div>
        {onRestoreBackup && (
          <button className="button" disabled={busy} onClick={onRestoreBackup}>
            <Icon name="import" /> Restore a Backup
          </button>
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
      <p className="backup-feedback" role="status" aria-live="polite">
        {progress || message}
      </p>
      <div className="settings-backup-actions">
        <fieldset
          className="workflow-fieldset form-stack backup-create"
          disabled={busy}
        >
          <legend>
            <Icon name="archive" /> Back up to Computer
          </legend>
          <div className="backup-create-layout">
            <div className="dialog-actions backup-primary-actions">
              <button
                className="button primary"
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
              </button>
              <button
                className="button"
                onClick={() => {
                  void perform('Choosing your backup folder…', async () => {
                    const selected =
                      await api.selectBackupFolder('BACKUP_DESTINATION');
                    if (selected) setDestination(selected);
                  });
                }}
              >
                Change Folder
              </button>
            </div>
            <div className="backup-location">
              <p>Save backups in:</p>
              {location ? (
                <BackupPath path={location} label="backup destination" />
              ) : (
                <p className="muted">
                  Choose a folder when you make your first backup.
                </p>
              )}
              {status && !status.lastBackup && (
                <p className="muted">
                  No manual backup recorded. Save and verify a copy now.
                </p>
              )}
              {status?.lastBackup && (
                <div className="backup-verified backup-last-success">
                  <strong>
                    <Icon name="check" /> Last backup saved safely
                  </strong>
                  <p>
                    {new Date(
                      status.lastBackup.manifest.createdAt,
                    ).toLocaleString()}
                  </p>
                  <BackupPath
                    path={status.lastBackup.directory}
                    label="last backup folder"
                  />
                </div>
              )}
            </div>
          </div>
        </fieldset>
        {onDriveBackup && (
          <section
            className="settings-drive-shortcut"
            aria-label="Back up to Drive"
          >
            <h3>
              <Icon name="arrow-up" /> Back up to Drive
            </h3>
            <p className="muted">
              Keep an encrypted copy off this computer, in your own Google
              Drive.
            </p>
            <p className="muted">
              Manual upload · Recovery passphrase required
            </p>
            <button
              className="button primary"
              disabled={busy}
              onClick={onDriveBackup}
            >
              Back up to Drive
            </button>
            <p className="settings-safety-note">
              Connecting an account does not create a backup.
            </p>
          </section>
        )}
      </div>
      <div className="settings-restore-heading">
        <h3>Restore a saved backup</h3>
        <p className="muted">
          Choose the format you have. Both create a separate copy.
        </p>
      </div>
      <div className="settings-restore-options">
        <fieldset
          id="settings-local-restore"
          tabIndex={-1}
          className="workflow-fieldset form-stack backup-restore"
          disabled={busy}
        >
          <legend>Local or USB folder</legend>
          <p className="muted">
            Choose the original backup folder from your computer or USB. Check
            its contents before restoring.
          </p>
          <button
            className="button"
            onClick={() => {
              void perform('Checking the selected backup…', async () => {
                const selected =
                  await api.selectBackupFolder('EXISTING_BACKUP');
                if (!selected) return;
                setBackupPath(selected);
                await verify(selected);
              });
            }}
          >
            Choose Backup
          </button>
          {preview && (
            <div
              className="backup-verified"
              aria-label="Verified backup details"
            >
              <strong>Backup is ready to restore</strong>
              <dl className="health-details">
                <div>
                  <dt>Business</dt>
                  <dd>{preview.business?.name ?? 'No business saved'}</dd>
                </div>
                <div>
                  <dt>Backup date</dt>
                  <dd>
                    {new Date(preview.manifest.createdAt).toLocaleString()}
                  </dd>
                </div>
                <div>
                  <dt>Contains</dt>
                  <dd>
                    {preview.invoiceCount} invoices · {preview.partyCount}{' '}
                    Parties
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
                    I understand this opens a separate saved copy. Keep my
                    current data safe and unchanged.
                  </label>
                  <button
                    className="button primary"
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
                  </button>
                </>
              )}
            </div>
          )}
          {restored && (
            <aside
              className="scope-callout backup-restored"
              aria-label="Restored workspace"
            >
              <h3>Your backup is restored</h3>
              <p className="path-text">{restored.directory}</p>
              <p>
                Open the restored data to review and continue. Your current data
                and original backup are safe. The normal app shortcut will open
                the selected copy next time.
              </p>
              <button
                className="button primary"
                onClick={() => {
                  void perform('Opening your restored data…', async () => {
                    await api.openRestoredCopy(restored.directory);
                    onWorkspaceOpened?.();
                  });
                }}
              >
                Open Restored Data
              </button>
            </aside>
          )}
        </fieldset>
        {restoreContent}
      </div>
      <details className="backup-diagnostics">
        <summary>Technical Details</summary>
        <fieldset className="workflow-fieldset form-stack" disabled={busy}>
          <p className="muted">
            The app also makes a safety backup when it starts. These copies stay
            saved until you remove them.
          </p>
          <p className="path-text">
            {status?.automaticStatus ?? 'Automatic status unavailable'}
          </p>
          <button
            className="button"
            onClick={() => {
              void perform('Checking backup status…', async () =>
                setStatus(await api.backupStatus()),
              );
            }}
          >
            Check Backup Status
          </button>
          <Field label="Backup location (advanced)">
            <input
              value={destination}
              onChange={(event) => setDestination(event.target.value)}
            />
          </Field>
          <Field label="Backup folder (advanced)">
            <input
              value={backupPath}
              onChange={(event) => {
                setBackupPath(event.target.value);
                setPreview(null);
                setConfirmed(false);
                setRestored(null);
              }}
            />
          </Field>
          <button
            className="button"
            disabled={!backupPath.trim()}
            onClick={() => {
              void perform('Verifying selected backup…', () =>
                verify(backupPath),
              );
            }}
          >
            Verify selected backup
          </button>
          {preview && (
            <p className="path-text">
              Schema {preview.manifest.schemaVersion} · SHA-256{' '}
              {preview.manifest.databaseSha256}
            </p>
          )}
        </fieldset>
      </details>
    </section>
  );
}
