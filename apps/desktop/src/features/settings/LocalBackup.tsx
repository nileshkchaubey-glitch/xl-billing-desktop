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
      <h2>Backup & restore drill</h2>
      <p className="muted">
        Create a verified SQLite backup with a checksum manifest. Restore
        creates a new test profile directory. Use synthetic data only.
      </p>
      <ErrorBanner message={error} />
      {message && (
        <p role="status" className="scope-callout path-text">
          {message}
        </p>
      )}
      <fieldset className="workflow-fieldset form-stack" disabled={busy}>
        <Field
          label="New backup directory"
          hint="Enter a new absolute directory path on this device."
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
        <Field
          label="New restore profile directory"
          hint="Choose a new empty destination for the isolated restore drill."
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
              setMessage(
                `Restore verified in a new test profile: ${result.directory}. The active workspace is unchanged. Close normally, then run: "XL-Billing-MVP-Beta.exe" --synthetic-profile "${result.directory}" (or use your installed xl-billing-desktop.exe path).`,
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
