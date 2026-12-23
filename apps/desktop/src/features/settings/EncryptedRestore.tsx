import { useRef, useState } from 'react';
import type {
  BackupResult,
  BillingApi,
} from '../../../../../packages/contracts';
import { Button, Input } from '../../components/FormControls';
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
      className="restore-old"
      aria-label="Restore encrypted backup"
      aria-busy={!!progress}
    >
      <h2>Restore encrypted backup</h2>
      <p className="settings-note">
        Choose the .xlbenc file. It works without internet and makes a separate
        copy. Your current data and the backup file stay as they are.
      </p>
      <ErrorBanner message={error} />
      <p className="backup-feedback" role="status">
        {progress}
      </p>
      <fieldset className="backup-more-fields" disabled={!!progress}>
        <Button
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
        </Button>
        {archive && !restored && (
          <>
            <BackupPath path={archive} label="encrypted backup file" />
            <Field label="Backup recovery passphrase">
              <Input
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
              Create a separate restored copy and keep the data I use now.
            </label>
            <Button
              kind="main"
              disabled={!confirmed || !passphrase}
              onClick={() =>
                void perform(
                  'Checking the passphrase and the backup…',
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
            </Button>
          </>
        )}
        {restored && (
          <aside
            className="backup-verified"
            aria-label="Verified encrypted recovery"
          >
            <strong>Backup restored and verified</strong>
            <BackupPath path={restored.directory} label="restored folder" />
            <p>
              The data you use now is not changed. If you open this copy, the
              app uses it from now on.
            </p>
            <label className="backup-option">
              <input
                type="checkbox"
                checked={activate}
                onChange={(event) => setActivate(event.target.checked)}
              />
              I confirm switching to this restored copy.
            </label>
            <Button
              kind="main"
              disabled={!activate}
              onClick={() =>
                void perform('Opening the restored data…', async () => {
                  await api.openRestoredCopy(restored.directory);
                  setActivate(false);
                  setRestored(null);
                  setArchive(null);
                  onWorkspaceOpened?.();
                })
              }
            >
              Open verified restored data
            </Button>
          </aside>
        )}
      </fieldset>
    </section>
  );
}
