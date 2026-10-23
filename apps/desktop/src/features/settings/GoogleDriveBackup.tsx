import { useEffect, useRef, useState } from 'react';
import type {
  BillingApi,
  GoogleDriveBackupResult,
} from '../../../../../packages/contracts';
import { ErrorBanner } from '../../components/ui';
import { errorMessage } from '../../lib/money';

export function GoogleDriveBackup({ api }: { api: BillingApi }) {
  const [connected, setConnected] = useState(false);
  const [account, setAccount] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [confirmPassphrase, setConfirmPassphrase] = useState('');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<GoogleDriveBackupResult | null>(null);
  const [progress, setProgress] = useState('');
  useEffect(() => {
    let alive = true;
    void api
      .googleDriveStatus()
      .then((value) => {
        if (alive) {
          setConnected(value.connected);
          setAccount(value.email ?? '');
        }
      })
      .catch((err) => {
        if (alive) setError(errorMessage(err));
      });
    return () => {
      alive = false;
    };
  }, [api]);
  async function upload() {
    if (lock.current || busy || !connected) return;
    if (passphrase !== confirmPassphrase) {
      setError('Recovery passphrases do not match.');
      return;
    }
    if (Array.from(passphrase).length < 14 || passphrase.length > 256) {
      setError('Choose a recovery passphrase with 14–256 characters.');
      return;
    }
    if (!consent) return;
    lock.current = true;
    setBusy(true);
    setSuccess(null);
    setError(null);
    setProgress(
      'Creating verified, encrypted backup and checking Google Drive…',
    );
    try {
      const result = await api.googleDriveBackup(passphrase, true);
      if (!result.verified)
        throw new Error(
          'Drive backup was not verified; no success can be reported.',
        );
      setSuccess(result);
      setPassphrase('');
      setConfirmPassphrase('');
      setConsent(false);
    } catch (cause) {
      setError(errorMessage(cause));
      setSuccess(null);
    } finally {
      lock.current = false;
      setBusy(false);
      setProgress('');
    }
  }
  return (
    <section
      id="settings-drive-backup"
      aria-label="Encrypted Google Drive backup"
      className="card settings-card drive-backup-card"
      aria-busy={busy}
    >
      <div className="drive-backup-heading">
        <h2>Encrypted Google Drive Backup</h2>
        <span
          className={connected ? 'backup-connected' : 'backup-disconnected'}
        >
          {connected ? 'Account connected locally' : 'Connect account first'}
        </span>
      </div>
      <p className="muted">
        Optional manual backup: make a fresh verified SQLite copy, encrypt it
        with AES-256-GCM and your recovery passphrase, upload only the encrypted
        file, and compare downloaded encrypted bytes with the local SHA-256.
      </p>
      <p className="muted">
        Billing and local backups work without internet. No automatic uploads,
        syncing, cloud restore or deletion of previous backups is enabled.
      </p>
      <ErrorBanner message={error} />
      {progress && (
        <p role="status" className="drive-backup-progress">
          {progress}
        </p>
      )}
      {success && (
        <aside
          className="backup-verified"
          role="status"
          aria-label="Verified encrypted cloud backup"
        >
          <strong>Encrypted Google Drive backup verified</strong>
          <p>Account: {success.googleAccount}</p>
          <p>File: {success.fileName}</p>
          <p className="path-text">
            Encrypted SHA-256: {success.ciphertextSha256}
          </p>
          <p className="muted">
            Preserve your recovery passphrase separately. This file is not
            readable in Drive without it.
          </p>
        </aside>
      )}
      {connected && <p className="muted">Account: {account}</p>}
      {!connected ? (
        <p>Connect Google Drive above before creating an encrypted backup.</p>
      ) : (
        <form
          className="form-stack drive-backup-form"
          onSubmit={(event) => {
            event.preventDefault();
            void upload();
          }}
        >
          <label>
            Recovery passphrase (14 characters minimum)
            <input
              type="password"
              autoComplete="new-password"
              value={passphrase}
              disabled={busy}
              onChange={(event) => {
                setPassphrase(event.target.value);
                setConsent(false);
              }}
            />
          </label>
          <label>
            Confirm recovery passphrase
            <input
              type="password"
              autoComplete="new-password"
              value={confirmPassphrase}
              disabled={busy}
              onChange={(event) => {
                setConfirmPassphrase(event.target.value);
                setConsent(false);
              }}
            />
          </label>
          <label className="drive-backup-consent">
            <input
              type="checkbox"
              checked={consent}
              disabled={busy}
              onChange={(event) => setConsent(event.target.checked)}
            />
            I have safely recorded the recovery passphrase and approve uploading
            an encrypted copy of this business database to my connected Google
            account.
          </label>
          <button
            type="submit"
            className="button primary"
            disabled={busy || !consent || !passphrase || !confirmPassphrase}
          >
            {busy
              ? 'Verifying encrypted cloud backup…'
              : 'Backup to Google Drive'}
          </button>
          <p className="muted">
            Up to 128 MiB per encrypted backup. Google Drive storage limits may
            apply. Recovery/decryption is a separate offline process; retain
            local/USB backups.
          </p>
        </form>
      )}
    </section>
  );
}
