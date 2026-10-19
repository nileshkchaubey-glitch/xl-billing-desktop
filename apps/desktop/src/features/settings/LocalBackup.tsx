import { useEffect, useRef, useState } from 'react';
import type {
  BackupPreview,
  BackupResult,
  BackupStatus,
  BillingApi,
} from '../../../../../packages/contracts';
import { ErrorBanner, Field } from '../../components/ui';
import { errorMessage } from '../../lib/money';

export function LocalBackup({
  api,
  onBusy,
  onWorkspaceOpened,
}: {
  api: BillingApi;
  onBusy?: (busy: boolean) => void;
  onWorkspaceOpened?: () => void;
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
    setMessage(
      'Backup verified. Review the details before creating a restored copy.',
    );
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
        <h2 id="backup-heading">Backup & Restore</h2>
        <p className="muted">
          Keep a verified copy of your saved billing records on another drive.
          Each backup is kept separately.
        </p>
      </div>
      <ErrorBanner message={error} />
      <p className="backup-feedback" role="status" aria-live="polite">
        {progress || message}
      </p>
      <fieldset
        className="workflow-fieldset form-stack backup-create"
        disabled={busy}
      >
        <legend>Create Backup</legend>
        <div className="backup-create-layout">
          <div className="backup-location">
            <p>
              Backup location:{' '}
              <span className="path-text">
                {location ||
                  'Choose a location when creating your first backup.'}
              </span>
            </p>
            {status?.lastBackup && (
              <div className="backup-verified backup-last-success">
                <strong>Last successful backup — Verified at creation</strong>
                <p>
                  {new Date(
                    status.lastBackup.manifest.createdAt,
                  ).toLocaleString()}
                </p>
                <p className="path-text">{status.lastBackup.directory}</p>
              </div>
            )}
          </div>
          <div className="dialog-actions backup-primary-actions">
            <button
              className="button primary"
              onClick={() => {
                void perform(
                  'Creating and verifying your backup…',
                  async () => {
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
                      'Backup created and verified. Your backup location is saved for next time.',
                    );
                  },
                );
              }}
            >
              Create Backup
            </button>
            <button
              className="button"
              onClick={() => {
                void perform('Choosing backup location…', async () => {
                  const selected =
                    await api.selectBackupFolder('BACKUP_DESTINATION');
                  if (selected) setDestination(selected);
                });
              }}
            >
              Change backup location
            </button>
          </div>
        </div>
      </fieldset>
      <fieldset
        className="workflow-fieldset form-stack backup-restore"
        disabled={busy}
      >
        <legend>Restore Backup</legend>
        <p className="muted">
          Create a separate restored workspace. Your current workspace stays
          open until you choose Open Restored Copy.
        </p>
        <button
          className="button"
          onClick={() => {
            void perform('Selecting and verifying backup…', async () => {
              const selected = await api.selectBackupFolder('EXISTING_BACKUP');
              if (!selected) return;
              setBackupPath(selected);
              await verify(selected);
            });
          }}
        >
          Choose Backup to Restore
        </button>
        {preview && (
          <div className="backup-verified" aria-label="Verified backup details">
            <strong>Verification passed</strong>
            <dl className="health-details">
              <div>
                <dt>Business</dt>
                <dd>{preview.business?.name ?? 'No business saved'}</dd>
              </div>
              <div>
                <dt>Created</dt>
                <dd>{new Date(preview.manifest.createdAt).toLocaleString()}</dd>
              </div>
              <div>
                <dt>Saved records</dt>
                <dd>
                  {preview.invoiceCount} invoices · {preview.partyCount} Parties
                </dd>
              </div>
              <div>
                <dt>Backup location</dt>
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
                  Create a separate restored copy of this business. Keep my
                  current workspace unchanged.
                </label>
                <button
                  className="button primary"
                  disabled={!confirmed}
                  onClick={() => {
                    void perform(
                      'Creating and verifying a restored workspace…',
                      async () => {
                        const result = await api.restoreBackupCopy(
                          preview.directory,
                          preview.manifest.databaseSha256,
                          confirmed,
                        );
                        setRestored(result);
                        setConfirmed(false);
                        setMessage(
                          'Restored copy verified. Your current workspace is still open.',
                        );
                      },
                    );
                  }}
                >
                  Create Restored Copy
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
            <h3>Your restored copy is ready</h3>
            <p className="path-text">{restored.directory}</p>
            <p>
              Open this copy to review its records and continue there. Your
              original workspace and backup are preserved. The normal app
              shortcut will use your selected copy next time.
            </p>
            <button
              className="button primary"
              onClick={() => {
                void perform('Opening restored workspace…', async () => {
                  await api.openRestoredCopy(restored.directory);
                  onWorkspaceOpened?.();
                });
              }}
            >
              Open Restored Copy
            </button>
          </aside>
        )}
      </fieldset>
      <details className="backup-diagnostics">
        <summary>Advanced diagnostics</summary>
        <fieldset className="workflow-fieldset form-stack" disabled={busy}>
          <p className="muted">
            Automatic startup backups remain enabled and are never pruned
            automatically.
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
            Refresh backup status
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
