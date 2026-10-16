import { useRef, useState } from 'react';
import type {
  BackupManifest,
  BillingApi,
} from '../../../../../packages/contracts';
import { ErrorBanner, Field } from '../../components/ui';
import { errorMessage } from '../../lib/money';

export function LocalBackup({ api }: { api: BillingApi }) {
  const [destination, setDestination] = useState('');
  const [backup, setBackup] = useState('');
  const [restoreDestination, setRestoreDestination] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [manifest, setManifest] = useState<BackupManifest | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const lock = useRef(false);
  async function perform(action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await action();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <section className="card settings-card">
      <h2>Backup and restore — test data only</h2>
      <p className="muted">
        A backup is a separate copy of your saved billing records. It can help
        you recover them if you make a mistake. Creating or checking a backup
        does not change your current invoices.
      </p>
      <p className="scope-callout">
        Follow Steps 1 and 2 to make a safe test copy. Step 3 is an advanced
        recovery drill and opens only in a different test profile. Automatic
        startup backups stay on the same disk; keep a separate copy on another
        drive for protection against disk failure.
      </p>
      <ErrorBanner message={error} />
      {message && (
        <p role="status" className="scope-callout path-text">
          {message}
        </p>
      )}
      <fieldset className="workflow-fieldset form-stack" disabled={busy}>
        <h3>Step 1 — Create a backup</h3>
        <p className="muted">
          Enter the full path of a <strong>new folder</strong>, not a folder
          that already exists. Its parent folder must exist. For example, if
          <code> C:\\development </code> exists, enter
          <code> C:\\development\\XL-Billing-Test-Backup-01</code>.
        </p>
        <Field
          label="New backup directory"
          hint="Use a new child folder; do not enter C:\\development alone."
        >
          <input
            value={destination}
            onChange={(event) => setDestination(event.target.value)}
          />
        </Field>
        <button
          className="button"
          disabled={!destination.trim()}
          onClick={() => {
            void perform(async () => {
              const result = await api.createBackup(destination);
              setMessage(
                `Backup created and verified: ${result.directory}. Schema ${result.manifest.schemaVersion}.`,
              );
              setBackup(result.directory);
              setManifest(result.manifest);
            });
          }}
        >
          Create verified backup
        </button>
        <h3>Step 2 — Check a backup</h3>
        <p className="muted">
          After Step 1, the folder path is filled in automatically. Select
          Validate backup to check its checksum, database integrity and links.
          Keep the database file and manifest.json together.
        </p>
        <Field label="Existing backup directory">
          <input
            value={backup}
            onChange={(event) => {
              setBackup(event.target.value);
              setManifest(null);
            }}
          />
        </Field>
        <button
          className="button"
          disabled={!backup.trim()}
          onClick={() => {
            void perform(async () => {
              const result = await api.validateBackup(backup);
              setManifest(result);
              setMessage(
                'Backup checksum, SQLite integrity, and foreign keys verified.',
              );
            });
          }}
        >
          Validate backup
        </button>
        {manifest && (
          <dl className="health-details">
            <div>
              <dt>Created</dt>
              <dd>{manifest.createdAt}</dd>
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
        )}
        <h3>Step 3 — Restore into another test profile (advanced)</h3>
        <p className="muted">
          Only use this when you want to test recovery. First validate an
          existing backup in Step 2. Enter a second, different{' '}
          <strong>new folder</strong>, type the confirmation exactly, then
          restore. This never overwrites the active billing profile. You must
          close the app and launch the restored test profile separately.
        </p>
        <Field
          label="New restore profile directory"
          hint="Example: C:\\development\\XL-Billing-Test-Restore-01 (must not exist yet)."
        >
          <input
            value={restoreDestination}
            onChange={(event) => setRestoreDestination(event.target.value)}
          />
        </Field>
        <Field
          label="Restore confirmation"
          hint="Type RESTORE TO NEW TEST PROFILE"
        >
          <input
            autoComplete="off"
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
            void perform(async () => {
              const result = await api.restoreBackup(
                backup,
                restoreDestination,
                confirmation,
              );
              const sourceSchema =
                result.sourceManifest?.schemaVersion ??
                result.manifest.schemaVersion;
              setMessage(
                `Restore verified in a new test profile: ${result.directory}. Source schema ${sourceSchema}; restored schema ${result.manifest.schemaVersion}. The original backup and active workspace are unchanged. Close normally, then run: "XL-Billing-MVP-Beta.exe" --synthetic-profile "${result.directory}" (or use your installed xl-billing-desktop.exe path).`,
              );
              setConfirmation('');
            });
          }}
        >
          Restore to new test profile
        </button>
        {busy && (
          <p role="status" className="muted">
            Checking local data…
          </p>
        )}
      </fieldset>
    </section>
  );
}
