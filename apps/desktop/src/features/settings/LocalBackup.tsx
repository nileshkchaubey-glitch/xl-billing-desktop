import { useRef, useState } from 'react';
import type {
  BackupFolderPurpose,
  BackupManifest,
  BackupResult,
  BillingApi,
} from '../../../../../packages/contracts';
import { ErrorBanner, Field } from '../../components/ui';
import { errorMessage } from '../../lib/money';

export function LocalBackup({
  api,
  onBusy,
}: {
  api: BillingApi;
  onBusy?: (busy: boolean) => void;
}) {
  const [destination, setDestination] = useState('');
  const [backup, setBackup] = useState('');
  const [restoreDestination, setRestoreDestination] = useState('');
  const [exactBackup, setExactBackup] = useState(false);
  const [exactRestore, setExactRestore] = useState(false);
  const [confirmation, setConfirmation] = useState('');
  const [manifest, setManifest] = useState<BackupManifest | null>(null);
  const [restored, setRestored] = useState<BackupResult | null>(null);
  const [progress, setProgress] = useState('');
  const [startupStatus, setStartupStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const lock = useRef(false);
  const busy = !!progress;
  async function perform(
    label: string,
    action: () => Promise<void>,
    keepMessage = false,
  ) {
    if (lock.current) return;
    lock.current = true;
    setProgress(label);
    onBusy?.(true);
    setError(null);
    if (!keepMessage) setMessage(null);
    try {
      await action();
    } catch (cause) {
      setError(
        `${errorMessage(cause)}. Check the folder and available disk space, then try again. Existing data is not overwritten.`,
      );
    } finally {
      lock.current = false;
      setProgress('');
      onBusy?.(false);
    }
  }
  function changeBackup(value: string) {
    setBackup(value);
    setManifest(null);
    setConfirmation('');
    setRestored(null);
    setMessage(null);
    setError(null);
  }
  function browse(purpose: BackupFolderPurpose) {
    void perform(
      'Choosing a folder…',
      async () => {
        const selected = await api.selectBackupFolder(purpose);
        // Cancellation is normal: preserve paths, verification and confirmation.
        if (selected === null) return;
        if (purpose === 'BACKUP_DESTINATION') {
          setDestination(selected);
          setExactBackup(false);
        } else if (purpose === 'EXISTING_BACKUP') {
          changeBackup(selected);
        } else {
          setRestoreDestination(selected);
          setExactRestore(false);
          setConfirmation('');
          setRestored(null);
        }
      },
      true,
    );
  }
  return (
    <section className="card settings-card backup-card" aria-busy={busy}>
      <h2>Backup and isolated restore</h2>
      <p className="muted">
        A backup is a separate copy of your saved billing records. Creating or
        checking a backup does not change your current invoices. Keep a verified
        copy on another drive to protect against disk failure.
      </p>
      <ErrorBanner message={error} />
      <div className="backup-feedback" role="status" aria-live="polite">
        {busy ? progress : message}
      </div>
      <fieldset className="workflow-fieldset form-stack" disabled={busy}>
        <legend>Automatic backups</legend>
        <p className="muted">
          XL Billing makes a checked backup when you open a saved workspace.
          These copies stay beside your database on the same disk. They are
          separate from the manual copies below and are not deleted
          automatically.
        </p>
        {startupStatus && <p className="path-text">{startupStatus}</p>}
        <button
          className="button"
          onClick={() => {
            void perform('Checking automatic backup status…', async () => {
              const health = await api.health();
              setStartupStatus(
                health.startupBackupStatus ??
                  'Automatic backup status is unavailable. Create a manual backup.',
              );
            });
          }}
        >
          Check automatic backup
        </button>
      </fieldset>
      <fieldset
        className="workflow-fieldset form-stack backup-step"
        disabled={busy}
      >
        <legend>Step 1 — Create a backup</legend>
        <p className="muted">
          Choose an existing folder. XL Billing creates a separate dated backup
          folder inside it and verifies the copy before showing success.
        </p>
        <button className="button" onClick={() => browse('BACKUP_DESTINATION')}>
          Browse for backup destination
        </button>
        <label className="backup-option">
          <input
            type="checkbox"
            checked={exactBackup}
            onChange={(event) => {
              setExactBackup(event.target.checked);
              setDestination('');
            }}
          />
          Use exact backup path (advanced)
        </label>
        <Field
          label={
            exactBackup ? 'New backup directory' : 'Backup destination folder'
          }
          hint={
            exactBackup
              ? 'Enter a new folder under an existing writable parent. Existing folders are refused.'
              : 'Browse above or type an existing folder path. A unique child folder is created automatically.'
          }
        >
          <input
            value={destination}
            onChange={(event) => setDestination(event.target.value)}
          />
        </Field>
        <button
          className="button primary"
          disabled={!destination.trim()}
          onClick={() => {
            void perform(
              'Creating and verifying your backup… Please keep XL Billing open.',
              async () => {
                const result = exactBackup
                  ? await api.createBackup(destination)
                  : await api.createBackupIn(destination);
                changeBackup(result.directory);
                setManifest(result.manifest);
                setMessage(
                  `Backup created and verified: ${result.directory}. Created ${new Date(result.manifest.createdAt).toLocaleString()}. Schema ${result.manifest.schemaVersion}.`,
                );
              },
            );
          }}
        >
          Create verified backup
        </button>
      </fieldset>
      <fieldset
        className="workflow-fieldset form-stack backup-step"
        disabled={busy}
      >
        <legend>Step 2 — Check a backup</legend>
        <p className="muted">
          Choose the backup folder containing manifest.json and the database.
          This check reads the backup without changing it. A newly created
          backup is already checked and selected here.
        </p>
        <button className="button" onClick={() => browse('EXISTING_BACKUP')}>
          Browse for existing backup
        </button>
        <Field label="Existing backup directory">
          <input
            value={backup}
            onChange={(event) => changeBackup(event.target.value)}
          />
        </Field>
        <button
          className="button"
          disabled={!backup.trim()}
          onClick={() => {
            void perform(
              'Checking the backup manifest, checksum and database…',
              async () => {
                setManifest(null);
                setConfirmation('');
                setRestored(null);
                const result = await api.validateBackup(backup);
                setManifest(result);
                setMessage(
                  'Backup checksum, SQLite integrity, and foreign keys verified. Manifest and migration compatibility verified.',
                );
              },
            );
          }}
        >
          Validate backup
        </button>
        {manifest && (
          <div className="backup-verified">
            <strong>Verification passed</strong>
            <dl className="health-details">
              <div>
                <dt>Backup location</dt>
                <dd className="path-text">{backup}</dd>
              </div>
              <div>
                <dt>Created</dt>
                <dd>
                  {new Date(manifest.createdAt).toLocaleString()} (
                  {manifest.createdAt})
                </dd>
              </div>
              <div>
                <dt>Schema version</dt>
                <dd>{manifest.schemaVersion}</dd>
              </div>
              <div>
                <dt>Database bytes</dt>
                <dd>{manifest.databaseBytes}</dd>
              </div>
              <div>
                <dt>SHA-256</dt>
                <dd className="path-text">{manifest.databaseSha256}</dd>
              </div>
            </dl>
          </div>
        )}
      </fieldset>
      <fieldset
        className="workflow-fieldset form-stack backup-step"
        disabled={busy}
      >
        <legend>Step 3 — Restore into another test profile</legend>
        <p className="muted">
          First check a backup in Step 2. Choose an existing destination folder
          for a new, isolated recovery copy. Recovery preserves the source
          profile's provenance and does not anonymize business data. This never
          overwrites the active billing profile or an existing backup. Nothing
          switches automatically.
        </p>
        <button
          className="button"
          onClick={() => browse('RESTORE_DESTINATION')}
        >
          Browse for restore destination
        </button>
        <label className="backup-option">
          <input
            type="checkbox"
            checked={exactRestore}
            onChange={(event) => {
              setExactRestore(event.target.checked);
              setRestoreDestination('');
              setConfirmation('');
              setRestored(null);
            }}
          />
          Use exact restore path (advanced)
        </label>
        <Field
          label={
            exactRestore
              ? 'New restore profile directory'
              : 'Restore destination folder'
          }
          hint={
            exactRestore
              ? 'The exact new profile folder must not exist yet.'
              : 'A uniquely named XL-Billing-Restored-Test folder will be created inside this existing folder.'
          }
        >
          <input
            value={restoreDestination}
            onChange={(event) => {
              setRestoreDestination(event.target.value);
              setConfirmation('');
              setRestored(null);
            }}
          />
        </Field>
        <Field
          label="Restore confirmation"
          hint="Type RESTORE TO NEW TEST PROFILE"
        >
          <input
            autoComplete="off"
            spellCheck={false}
            value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)}
          />
        </Field>
        <button
          className="button"
          disabled={
            !manifest ||
            !restoreDestination.trim() ||
            confirmation !== 'RESTORE TO NEW TEST PROFILE'
          }
          onClick={() => {
            void perform(
              'Restoring and verifying a new test profile… Please keep XL Billing open.',
              async () => {
                const restore = exactRestore
                  ? api.restoreBackup
                  : api.restoreBackupIn;
                const result = await restore(
                  backup,
                  restoreDestination,
                  confirmation,
                );
                setRestored(result);
                setMessage(
                  `Restore verified in a new test profile: ${result.directory}. Source schema ${result.sourceManifest?.schemaVersion ?? result.manifest.schemaVersion}; restored schema ${result.manifest.schemaVersion}. The original backup and active workspace are unchanged.`,
                );
                setConfirmation('');
              },
            );
          }}
        >
          Restore to new test profile
        </button>
        {restored && (
          <aside
            className="scope-callout"
            aria-label="Open restored test profile"
          >
            <h3>Open your restored test copy</h3>
            <p>
              Restored folder:{' '}
              <span className="path-text">{restored.directory}</span>
            </p>
            <ol>
              <li>Close XL Billing normally after this operation finishes.</li>
              <li>
                Make a copy of your XL Billing shortcut and name it “XL Billing
                — restored test”.
              </li>
              <li>
                Right-click that copy and choose Properties.{' '}
                {restored.executablePath
                  ? 'Replace its Target with the exact text below:'
                  : 'Append a space and the text below to its Target, leaving the executable path unchanged:'}
              </li>
            </ol>
            <code className="path-text">
              {restored.executablePath ? `"${restored.executablePath}" ` : ''}
              {restored.profileArgument ?? '--synthetic-profile'} "
              {restored.directory}"
            </code>
            {restored.executablePath && (
              <p>
                Application used for this restore:{' '}
                <span className="path-text">{restored.executablePath}</span>
              </p>
            )}
            <p>
              Open the copied shortcut. Check the restored records before using
              the copy for testing. Your original shortcut still opens the
              original workspace. These instructions do not run any commands.
            </p>
            {restored.profileArgument === '--imported-profile' && (
              <p>
                This recovery copy retains imported-profile provenance. A copy
                of business records remains business data; owner approval is
                required before live use.
              </p>
            )}
          </aside>
        )}
      </fieldset>
    </section>
  );
}
