import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type {
  BackupPreview,
  BackupResult,
  BillingApi,
  CloudRestoreCandidate,
  CloudRestoreListing,
} from '../../../../../packages/contracts';
import { ErrorBanner, Modal } from '../../components/ui';
import { errorMessage } from '../../lib/money';
import { BackupPath } from './BackupPath';

const downloadTimeout = 90_000;
const downloadTimeoutMessage =
  'The OneDrive download took too long. Check your connection and try again.';
const availability = {
  ready: 'Available',
  onlineOnly: 'Online only',
  stillSyncing: 'Still syncing',
  unavailable: 'Unavailable',
};

type RestoreProps = {
  api: BillingApi;
  onBusy: (busy: boolean) => void;
  onWorkspaceOpened?: () => void;
};

type ActivePreview = {
  id: string;
  timer: ReturnType<typeof window.setTimeout>;
};

export function CloudRestoreEntry({
  disabled,
  ...props
}: RestoreProps & { disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="button"
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        Restore from OneDrive
      </button>
      {open && <CloudRestore {...props} onClose={() => setOpen(false)} />}
    </>
  );
}

export function CloudRestore({
  api,
  onBusy,
  onWorkspaceOpened,
  onClose,
  preferred,
}: RestoreProps & { onClose: () => void; preferred?: string }) {
  const [listing, setListing] = useState<CloudRestoreListing | null>(null);
  const [listVersion, setListVersion] = useState(0);
  const [loading, setLoading] = useState(true);
  const [preview, setPreview] = useState<BackupPreview | null>(null);
  const [restored, setRestored] = useState<BackupResult | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const active = useRef<ActivePreview | null>(null);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const preferredBackup = listing?.candidates.find(
    (candidate) => candidate.directory === preferred,
  );
  const ordered =
    preferredBackup && listing
      ? [
          preferredBackup,
          ...listing.candidates.filter(
            (candidate) => candidate !== preferredBackup,
          ),
        ]
      : listing?.candidates;

  const previewFromHistory = useEffectEvent((results: CloudRestoreListing) => {
    const candidate = results.candidates.find(
      (entry) => entry.directory === preferred,
    );
    if (candidate) void choose(candidate);
  });

  useEffect(() => {
    let observing = true;
    void api.cloudRestoreList().then(
      (result) => {
        if (!observing) return;
        setListing(result);
        setLoading(false);
        if (listVersion === 0 && preferred) previewFromHistory(result);
      },
      (cause: unknown) => {
        if (!observing) return;
        setMessage(errorMessage(cause));
        setLoading(false);
      },
    );
    return () => {
      observing = false;
    };
  }, [api, listVersion, preferred]);

  useEffect(
    () => () => {
      if (active.current) {
        window.clearTimeout(active.current.timer);
        void api.cloudRestoreCancel(active.current.id).catch(() => {});
      }
    },
    [api],
  );

  useEffect(() => {
    if (preview || restored) resultHeading.current?.focus();
  }, [preview, restored]);

  function finishPreview(id: string) {
    if (active.current?.id !== id) return false;
    window.clearTimeout(active.current.timer);
    active.current = null;
    setProgress(null);
    onBusy(false);
    return true;
  }

  function cancelPreview(reason?: string) {
    const id = active.current?.id;
    if (!id || !finishPreview(id)) return;
    setMessage(reason ?? null);
    void api.cloudRestoreCancel(id).catch(() => {});
  }

  async function choose(candidate: CloudRestoreCandidate) {
    if (
      active.current ||
      progress ||
      candidate.state === 'stillSyncing' ||
      candidate.state === 'unavailable'
    )
      return;
    const id = window.crypto.randomUUID();
    setMessage(null);
    setProgress(
      candidate.state === 'onlineOnly'
        ? 'Downloading from OneDrive…'
        : 'Verifying backup…',
    );
    onBusy(true);
    active.current = {
      id,
      timer: window.setTimeout(
        () => cancelPreview(downloadTimeoutMessage),
        downloadTimeout,
      ),
    };
    try {
      const result = await api.cloudRestorePreview(candidate.directory, id);
      if (finishPreview(id)) setPreview(result);
    } catch (cause) {
      if (finishPreview(id)) setMessage(errorMessage(cause));
    }
  }

  async function perform(status: string, action: () => Promise<void>) {
    if (progress) return;
    setProgress(status);
    setMessage(null);
    onBusy(true);
    try {
      await action();
    } catch (cause) {
      setMessage(errorMessage(cause));
    } finally {
      setProgress(null);
      onBusy(false);
    }
  }

  function close() {
    if (progress && !active.current) return;
    cancelPreview();
    onClose();
  }

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title="Restore from OneDrive"
      description="Choose a backup and verify it before creating a separate copy on this PC."
      wide
    >
      <div className="cloud-restore">
        {(loading || progress) && (
          <p role="status">{progress ?? 'Finding OneDrive backups…'}</p>
        )}
        <ErrorBanner message={message} />
        {!preview && !restored && (
          <>
            {listing && !listing.signedIn && (
              <p>
                OneDrive is not signed in on this PC. Open OneDrive from the
                Start menu and sign in, then check again.
              </p>
            )}
            {listing?.signedIn && !ordered?.length && (
              <p>No OneDrive backups found.</p>
            )}
            {!!ordered?.length && (
              <ul className="cloud-restore-list" aria-label="OneDrive backups">
                {ordered.map((candidate) => (
                  <li key={candidate.directory}>
                    <div>
                      <strong>
                        {new Date(candidate.createdAt).toLocaleString()}
                      </strong>
                      {' · '}
                      {candidate.accountLabel}
                      <div className="muted">{candidate.name}</div>
                    </div>
                    <span>{availability[candidate.state]}</span>
                    <button
                      type="button"
                      className="button"
                      aria-label={`Preview backup ${candidate.name}`}
                      disabled={
                        !!progress ||
                        candidate.state === 'stillSyncing' ||
                        candidate.state === 'unavailable'
                      }
                      onClick={() => void choose(candidate)}
                    >
                      Preview
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {active.current ? (
              <button
                type="button"
                className="button"
                onClick={() => cancelPreview()}
              >
                Cancel download
              </button>
            ) : (
              <button
                type="button"
                className="button"
                disabled={loading}
                onClick={() => {
                  setMessage(null);
                  setLoading(true);
                  setListVersion((current) => current + 1);
                }}
              >
                Check again
              </button>
            )}
          </>
        )}
        {preview && !restored && (
          <>
            <h3 ref={resultHeading} tabIndex={-1}>
              Verify this backup
            </h3>
            <dl className="cloud-restore-facts">
              <div>
                <dt>Business</dt>
                <dd>{preview.business?.name ?? 'No business name'}</dd>
              </div>
              <div>
                <dt>Backup date</dt>
                <dd>{new Date(preview.manifest.createdAt).toLocaleString()}</dd>
              </div>
              <div>
                <dt>Parties</dt>
                <dd>{preview.partyCount}</dd>
              </div>
              <div>
                <dt>Invoices</dt>
                <dd>{preview.invoiceCount}</dd>
              </div>
            </dl>
            <label className="backup-option">
              <input
                type="checkbox"
                checked={confirmation}
                disabled={!!progress}
                onChange={(event) => setConfirmation(event.target.checked)}
              />
              Create a separate restored copy outside OneDrive and keep my
              current workspace.
            </label>
            <div className="cloud-actions">
              <button
                type="button"
                className="button primary"
                disabled={!confirmation || !!progress}
                onClick={() =>
                  void perform(
                    'Creating and verifying a local copy…',
                    async () => {
                      const copy = await api.cloudRestoreCopy(
                        preview.directory,
                        preview.manifest.databaseSha256,
                        confirmation,
                      );
                      setRestored(copy);
                      setConfirmation(false);
                    },
                  )
                }
              >
                Restore copy
              </button>
              <button
                type="button"
                className="button"
                disabled={!!progress}
                onClick={() => {
                  setPreview(null);
                  setConfirmation(false);
                  setMessage(null);
                }}
              >
                Choose another backup
              </button>
            </div>
          </>
        )}
        {restored && (
          <>
            <h3 ref={resultHeading} tabIndex={-1}>
              Backup restored and verified
            </h3>
            <p>
              The restored copy is on this PC, outside OneDrive. Your current
              workspace is unchanged.
            </p>
            <BackupPath
              path={restored.directory}
              label="restored workspace folder"
            />
            <label className="backup-option">
              <input
                type="checkbox"
                checked={confirmation}
                disabled={!!progress}
                onChange={(event) => setConfirmation(event.target.checked)}
              />
              I confirm switching to this restored workspace.
            </label>
            <button
              type="button"
              className="button primary"
              disabled={!confirmation || !!progress}
              onClick={() =>
                void perform('Opening restored workspace…', async () => {
                  await api.openRestoredCopy(restored.directory);
                  onWorkspaceOpened?.();
                  onClose();
                })
              }
            >
              Open verified restored data
            </button>
          </>
        )}
      </div>
    </Modal>
  );
}
