import { useRef, useState } from 'react';
import type {
  BackupResult,
  BillingApi,
} from '../../../../../packages/contracts';
import { ErrorBanner, Field } from '../../components/ui';
import { errorMessage } from '../../lib/money';
import { BackupPath } from './BackupPath';

export function EncryptedRestore({
  api,
  onBusy,
  onWorkspaceOpened,
}: {
  api: BillingApi;
  onBusy?: (busy: boolean) => void;
  onWorkspaceOpened?: () => void;
}) {
  const [archive, setArchive] = useState<string | null>(null);
  const [passphrase, setPassphrase] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [activate, setActivate] = useState(false);
  const [restored, setRestored] = useState<BackupResult | null>(null);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState<string | null>(null);
  const lock = useRef(false);
  async function perform(label: string, action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setError(null);
    setProgress(label);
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
  return (
    <section
      className="card settings-card"
      aria-label="Restore encrypted backup"
      aria-busy={!!progress}
    >
      <h2>Restore encrypted backup</h2>
      <p>
        Choose a downloaded .xlbenc file. Recovery works offline and creates a
        separate workspace. Your current data and backup are preserved.
      </p>
      <ErrorBanner message={error} />
      <p role="status">{progress}</p>
      <fieldset className="workflow-fieldset form-stack" disabled={!!progress}>
        <button
          className="button"
          onClick={() =>
            void perform('Choosing backup…', async () => {
              setArchive(null);
              setPassphrase('');
              setConfirmed(false);
              setActivate(false);
              setRestored(null);
              setArchive(await api.selectEncryptedBackup());
            })
          }
        >
          Restore from encrypted file…
        </button>
        {archive && !restored && (
          <>
            <BackupPath path={archive} label="encrypted backup file" />
            <Field label="Backup recovery passphrase">
              <input
                type="password"
                autoComplete="off"
                maxLength={256}
                value={passphrase}
                onChange={(event) => {
                  setPassphrase(event.target.value);
                  setConfirmed(false);
                }}
              />
            </Field>
            <label className="backup-option">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(event) => setConfirmed(event.target.checked)}
              />
              Create a separate restored copy; preserve my current workspace.
            </label>
            <button
              className="button primary"
              disabled={!confirmed || !passphrase}
              onClick={() =>
                void perform(
                  'Authenticating and verifying recovery…',
                  async () => {
                    try {
                      setRestored(
                        await api.restoreEncryptedBackup(
                          archive,
                          passphrase,
                          confirmed,
                        ),
                      );
                    } finally {
                      setPassphrase('');
                      setConfirmed(false);
                    }
                  },
                )
              }
            >
              Decrypt and restore copy
            </button>
          </>
        )}
        {restored && (
          <aside
            className="backup-verified"
            aria-label="Verified encrypted recovery"
          >
            <strong>Backup restored and verified</strong>
            <BackupPath
              path={restored.directory}
              label="restored workspace folder"
            />
            <p>
              Your current workspace is unchanged. Opening this copy selects it
              for this app and future restarts.
            </p>
            <label className="backup-option">
              <input
                type="checkbox"
                checked={activate}
                onChange={(event) => setActivate(event.target.checked)}
              />
              I confirm switching to this restored workspace.
            </label>
            <button
              className="button primary"
              disabled={!activate}
              onClick={() =>
                void perform('Opening restored workspace…', async () => {
                  await api.openRestoredCopy(restored.directory);
                  setActivate(false);
                  setRestored(null);
                  setArchive(null);
                  onWorkspaceOpened?.();
                })
              }
            >
              Open verified restored data
            </button>
          </aside>
        )}
      </fieldset>
    </section>
  );
}
