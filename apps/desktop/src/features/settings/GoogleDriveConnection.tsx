import { useEffect, useState } from 'react';
import type {
  BillingApi,
  GoogleDriveStatus,
} from '../../../../../packages/contracts';
import { ErrorBanner } from '../../components/ui';
import { errorMessage } from '../../lib/money';

const PERMISSION = 'https://www.googleapis.com/auth/drive.file';

export function GoogleDriveConnection({
  api,
  onChanged,
}: {
  api: BillingApi;
  onChanged?: () => void;
}) {
  const [status, setStatus] = useState<GoogleDriveStatus | null>(null);
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    void api
      .googleDriveStatus()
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

  async function perform(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    setFeedback('');
    try {
      await action();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }
  async function connect() {
    await perform(async () => {
      const next = await api.googleDriveConnect(
        clientId.trim(),
        clientSecret.trim(),
      );
      setStatus(next);
      onChanged?.();
      setClientId('');
      setClientSecret('');
      setFeedback(
        'Connected after Google consent. No files have been uploaded.',
      );
    });
  }
  async function check() {
    await perform(async () => {
      const next = await api.googleDriveCheck();
      setStatus(next);
      setFeedback(
        'Google Drive account verified online. No backup has been uploaded.',
      );
    });
  }
  async function disconnect() {
    if (!confirmDisconnect) return;
    await perform(async () => {
      const outcome = await api.googleDriveDisconnect();
      setStatus({
        connected: false,
        email: null,
        name: null,
        scope: PERMISSION,
        onlineVerified: false,
        clientConfigured: status?.clientConfigured ?? false,
      });
      setConfirmDisconnect(false);
      onChanged?.();
      setFeedback(
        outcome.remoteRevoked
          ? 'Disconnected locally and Google permission revoked.'
          : 'Removed from Windows Credential Manager. Google permission could not be revoked online; remove XL Billing access from your Google Account permissions if needed.',
      );
    });
  }
  return (
    <section
      className="card settings-card google-drive-connect"
      id="settings-google-drive"
      aria-label="Google Drive connection"
      aria-busy={busy}
    >
      <div className="google-drive-heading">
        <div>
          <h2>Google Drive Connection</h2>
          <p className="muted">
            Optional · Explicit consent · Windows credential protection
          </p>
        </div>
        <span
          className={
            'google-drive-status ' + (status?.connected ? 'is-connected' : '')
          }
        >
          {status === null
            ? 'Checking…'
            : status.connected
              ? 'Connected locally'
              : 'Not connected'}
        </span>
      </div>
      <p className="muted">
        Offline billing works without Google. This connection only grants access
        to files created or opened by XL Billing; it cannot browse your entire
        Drive. Drive backups are a separate feature and are not enabled here.
      </p>
      <ErrorBanner message={error} />
      {feedback && (
        <p role="status" className="google-drive-feedback">
          {feedback}
        </p>
      )}
      {status?.connected ? (
        <div className="form-stack">
          <p>
            <strong>Google account:</strong>{' '}
            {status.email || 'Email unavailable'}
          </p>
          {status.name && <p className="muted">{status.name}</p>}
          <p className="muted">
            {status.onlineVerified
              ? 'Verified with Google this session'
              : 'Connection saved securely on this PC; online status not checked this session'}
          </p>
          <div className="action-buttons">
            <button
              className="button"
              type="button"
              disabled={busy}
              onClick={() => void check()}
            >
              Check Connection
            </button>
          </div>
          <label className="google-drive-disconnect">
            <input
              type="checkbox"
              checked={confirmDisconnect}
              disabled={busy}
              onChange={(event) => setConfirmDisconnect(event.target.checked)}
            />
            Disconnect this Google account and remove locally stored
            authorization.
          </label>
          <button
            type="button"
            className="button"
            disabled={busy || !confirmDisconnect}
            onClick={() => void disconnect()}
          >
            Disconnect Google
          </button>
        </div>
      ) : (
        <div className="form-stack">
          <p className="muted">
            Before connecting, create a Google Cloud OAuth Client of type{' '}
            <strong>Desktop app</strong>
            and enable the Google Drive API. Google may require OAuth consent
            testing or verification. Do not paste your Google password here.
          </p>
          {status?.clientConfigured && (
            <p role="status">
              Google Desktop connection is configured for this app. Click
              Connect to sign in.
            </p>
          )}
          {!status?.clientConfigured && (
            <label>
              Google Desktop OAuth Client ID
              <input
                autoComplete="off"
                spellCheck={false}
                placeholder="123456789-abc.apps.googleusercontent.com"
                value={clientId}
                disabled={busy}
                onChange={(e) => setClientId(e.target.value)}
              />
            </label>
          )}
          {!status?.clientConfigured && (
            <label>
              Desktop OAuth Client Secret (only if Google issued one)
              <input
                type="password"
                autoComplete="off"
                value={clientSecret}
                disabled={busy}
                onChange={(e) => setClientSecret(e.target.value)}
              />
            </label>
          )}
          <p className="muted">
            On Connect, your system browser opens Google's sign-in and
            permission page. Only after your approval will the authorization be
            stored in Windows Credential Manager.
          </p>
          <button
            type="button"
            className="button primary"
            disabled={busy || (!clientId.trim() && !status?.clientConfigured)}
            onClick={() => void connect()}
          >
            {busy ? 'Waiting for Google consent…' : 'Connect Google Drive'}
          </button>
        </div>
      )}
    </section>
  );
}
