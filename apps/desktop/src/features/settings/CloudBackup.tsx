import { useEffect, useRef, useState } from 'react';
import type {
  BillingApi,
  CloudBackupState,
  CloudBackupStatus,
  CloudGeneration,
  CloudRoot,
  CloudSchedule,
} from '../../../../../packages/contracts';
import { errorMessage } from '../../lib/money';
import { BackupPath } from './BackupPath';
import { uploadAge, type CloudBackupModel } from './useCloudBackupStatus';

const headlines: Record<CloudBackupState, string> = {
  notSetUp: 'Cloud backup is not set up',
  oneDriveMissing: 'OneDrive is not signed in on this PC',
  backingUp: 'Making your backup…',
  uploading: 'Saved. Uploading to OneDrive…',
  safe: 'Your data is safe in OneDrive',
  savedUnconfirmed:
    'Saved in your OneDrive folder. We could not confirm the upload.',
  old: 'Your last safe backup is old',
  problem: 'Backup needs attention',
};
const tones: Record<CloudBackupState, string> = {
  notSetUp: 'neutral',
  oneDriveMissing: 'warning',
  backingUp: 'working',
  uploading: 'warning',
  safe: 'safe',
  savedUnconfirmed: 'warning',
  old: 'warning',
  problem: 'problem',
};
const schedules: Record<CloudSchedule, string> = {
  daily: 'Daily',
  every7Days: 'Every 7 days',
  every15Days: 'Every 15 days',
  monthly: 'Every month',
  manual: 'Manual only',
};
const progressSteps = [
  ['saving', 'Saving your data'],
  ['checking', 'Checking the copy'],
  ['copying', 'Copying to OneDrive'],
  ['uploading', 'Uploading'],
  ['safe', 'Safe'],
] as const;
const verifiable =
  'Saved in your OneDrive folder. We cannot confirm the upload on this PC. Open onedrive.com and check that both files of the newest backup are there.';
const slowUpload =
  'Still uploading. OneDrive may be paused, offline or full. Open OneDrive and check.';

function timestamp(date: string) {
  return new Date(date).toLocaleString();
}
function size(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
}
function elapsed(time: string | null) {
  if (!time) return '';
  const minutes = Math.max(
    0,
    Math.floor((Date.now() - Date.parse(time)) / 60_000),
  );
  if (minutes < 1) return ' · just now';
  if (minutes < 60) return ` · ${minutes} min ago`;
  if (minutes < 24 * 60) return ` · ${Math.floor(minutes / 60)} h ago`;
  return ` · ${Math.floor(minutes / (24 * 60))} d ago`;
}

export function CloudBackupChip({
  model,
  onOpen,
  disabled,
}: {
  model: CloudBackupModel;
  onOpen: () => void;
  disabled: boolean;
}) {
  const status = model.status;
  const state = model.progress ? 'backingUp' : (status?.state ?? 'notSetUp');
  const attention = status?.attention || state === 'problem';
  const text = attention
    ? 'Backup needs attention'
    : state === 'safe'
      ? `Backup safe${elapsed(status?.lastSafeAt ?? null)}`
      : state === 'uploading'
        ? 'Uploading…'
        : status
          ? headlines[state]
          : 'Cloud backup';
  return (
    <button
      type="button"
      className="cloud-backup-chip"
      data-tone={attention ? 'problem' : tones[state]}
      onClick={onOpen}
      disabled={disabled}
      title="Open cloud backup settings"
    >
      <span aria-hidden="true">
        {state === 'safe' && !attention ? '✓' : '●'}
      </span>{' '}
      {text}
    </button>
  );
}

export function CloudBackup({
  api,
  model,
  onLocal,
  onRestore,
}: {
  api: BillingApi;
  model: CloudBackupModel;
  onLocal: () => void;
  onRestore?: (generation?: CloudGeneration) => void;
}) {
  const { status } = model;
  const state = model.progress ? 'backingUp' : (status?.state ?? 'notSetUp');
  const locked = model.busy || state === 'backingUp';
  const [stage, setStage] = useState<
    'welcome' | 'accounts' | 'folder' | 'test' | null
  >(null);
  const [roots, setRoots] = useState<CloudRoot[]>([]);
  const [rootId, setRootId] = useState('');
  const [folder, setFolder] = useState<string | null>(null);
  const [acknowledged, setAcknowledged] = useState(false);
  const [detecting, setDetecting] = useState(false);
  const [setupError, setSetupError] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const setupHeading = useRef<HTMLHeadingElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const initialRender = useRef(true);
  useEffect(() => {
    if (stage) setupHeading.current?.focus();
    else if (!initialRender.current) {
      const target = opener.current;
      if (target?.isConnected && !target.matches(':disabled')) target.focus();
      else heading.current?.focus();
    }
    initialRender.current = false;
  }, [stage]);

  const refresh = model.refresh;
  useEffect(() => {
    void refresh();
  }, [refresh]);

  function start(event: React.MouseEvent<HTMLButtonElement>) {
    opener.current = event.currentTarget;
    setRoots([]);
    setStage('welcome');
    setSetupError(null);
    setChecked(false);
  }

  async function findAccounts() {
    setDetecting(true);
    setSetupError(null);
    try {
      const found = await api.cloudBackupDetect();
      setRoots(found);
      setRootId(found.length === 1 ? found[0].id : '');
      setStage('accounts');
    } catch (cause) {
      setSetupError(errorMessage(cause));
    } finally {
      setDetecting(false);
    }
  }

  async function pickFolder() {
    setDetecting(true);
    setSetupError(null);
    try {
      const path = await api.selectBackupFolder('BACKUP_DESTINATION');
      if (path) setFolder(path);
    } catch (cause) {
      setSetupError(errorMessage(cause));
    } finally {
      setDetecting(false);
    }
  }

  function run() {
    setChecked(false);
    void model.run();
  }
  const recheck = () => void model.perform(() => api.cloudBackupRecheck());
  const schedule = status?.schedule ?? 'daily';
  const canFinish =
    state === 'safe' ||
    state === 'old' ||
    state === 'savedUnconfirmed' ||
    (state === 'uploading' && !!status && uploadAge(status) >= 15 * 60_000);
  const caption =
    status?.problem?.message ??
    (state === 'uploading' && status && uploadAge(status) >= 15 * 60_000
      ? slowUpload
      : state === 'savedUnconfirmed'
        ? verifiable
        : state === 'uploading'
          ? 'Keep this PC on and connected to the internet.'
          : null);
  const canRun =
    state === 'safe' ||
    state === 'old' ||
    state === 'uploading' ||
    state === 'savedUnconfirmed' ||
    (state === 'notSetUp' && !!status?.folder) ||
    status?.problem?.action === 'retry';
  const canChoose =
    !status ||
    state === 'notSetUp' ||
    status?.problem?.action === 'chooseFolder';
  const details = status?.problem;
  const canCheck =
    state === 'uploading' ||
    state === 'oneDriveMissing' ||
    details?.action === 'checkAgain' ||
    (!status && !!model.error);
  const scheduleControl = (
    <label className="cloud-schedule">
      Automatic backup
      <select
        value={schedule}
        disabled={locked}
        onChange={(event) => {
          const next = event.target.value as CloudSchedule;
          void model.perform(() => api.cloudBackupSetSchedule(next));
        }}
      >
        {Object.entries(schedules).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <div className="cloud-backup">
      <div
        className="cloud-banner"
        data-tone={tones[state]}
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        <h3 ref={heading} tabIndex={-1}>
          <span aria-hidden="true">
            {state === 'safe' ? '✓' : state === 'problem' ? '!' : '●'}
          </span>{' '}
          {status || model.progress
            ? headlines[state]
            : model.error
              ? 'Backup needs attention'
              : 'Checking cloud backup…'}
        </h3>
        {caption && <p>{caption}</p>}
      </div>
      <div className="cloud-actions" hidden={!!stage}>
        {canChoose && !canRun && (
          <button
            type="button"
            className="button primary"
            disabled={locked}
            onClick={start}
          >
            {details?.action === 'chooseFolder' ? 'Choose folder' : 'Set up'}
          </button>
        )}
        {canRun && state !== 'savedUnconfirmed' && state !== 'uploading' && (
          <button
            type="button"
            className="button primary"
            disabled={locked}
            onClick={run}
          >
            {state === 'notSetUp'
              ? 'Make my first backup'
              : state === 'problem'
                ? 'Try again'
                : 'Back up now'}
          </button>
        )}
        {canCheck && (
          <button
            type="button"
            className="button primary"
            disabled={locked}
            onClick={recheck}
          >
            Check again
          </button>
        )}
        {state === 'savedUnconfirmed' && !checked && (
          <button
            type="button"
            className="button primary"
            onClick={() => setChecked(true)}
          >
            How to check
          </button>
        )}
      </div>
      {stage && (
        <section className="cloud-setup" aria-labelledby="cloud-setup-heading">
          <h4 id="cloud-setup-heading" ref={setupHeading} tabIndex={-1}>
            {stage === 'welcome'
              ? 'Set up cloud backup'
              : stage === 'accounts'
                ? 'Find your OneDrive'
                : stage === 'folder'
                  ? 'Choose the backup folder'
                  : 'Test your cloud backup'}
          </h4>
          {stage === 'welcome' && (
            <>
              <p>Keep a copy of your billing data in your own OneDrive.</p>
              <button
                type="button"
                className="button primary"
                disabled={detecting}
                onClick={() => void findAccounts()}
              >
                Start
              </button>
            </>
          )}
          {stage === 'accounts' &&
            (roots.length ? (
              <>
                <fieldset className="cloud-account-list">
                  <legend>
                    {roots.length === 1
                      ? 'OneDrive found'
                      : 'Choose a OneDrive account'}
                  </legend>
                  {roots.map((root) => (
                    <label key={root.id}>
                      <input
                        type="radio"
                        name="cloud-account"
                        value={root.id}
                        checked={rootId === root.id}
                        onChange={() => setRootId(root.id)}
                      />{' '}
                      {root.label}
                    </label>
                  ))}
                </fieldset>
                <button
                  type="button"
                  className="button primary"
                  disabled={!rootId}
                  onClick={() => {
                    setFolder(null);
                    setAcknowledged(false);
                    setStage('folder');
                  }}
                >
                  Use this OneDrive
                </button>
              </>
            ) : (
              <>
                <p>OneDrive is not signed in on this PC</p>
                <ol>
                  <li>Open OneDrive from the Start menu.</li>
                  <li>Sign in.</li>
                  <li>Come back here.</li>
                </ol>
                <button
                  type="button"
                  className="button primary"
                  disabled={detecting}
                  onClick={() => void findAccounts()}
                >
                  Check again
                </button>
              </>
            ))}
          {stage === 'folder' && (
            <>
              <p>
                {roots.find((root) => root.id === rootId)?.label} ·{' '}
                {folder ?? 'XL Billing Backups'}
              </p>
              <button
                type="button"
                className="button"
                disabled={locked || detecting}
                onClick={() => void pickFolder()}
              >
                Advanced: choose another folder
              </button>
              {folder && (
                <p>
                  Cloud backup needs a OneDrive folder. Use Local Backup for
                  other folders.{' '}
                  <button type="button" className="button" onClick={onLocal}>
                    Open Local Backup
                  </button>
                </p>
              )}
              <label className="cloud-privacy">
                <input
                  type="checkbox"
                  checked={acknowledged}
                  onChange={(event) => setAcknowledged(event.target.checked)}
                />
                This copy of your billing data is not password-protected. Anyone
                who can open this OneDrive can read it.
              </label>
              <button
                type="button"
                className="button primary"
                disabled={!acknowledged || locked || detecting}
                onClick={async () => {
                  if (
                    await model.perform(() =>
                      api.cloudBackupSetup(rootId, folder, acknowledged),
                    )
                  )
                    setStage('test');
                }}
              >
                Use this folder
              </button>
            </>
          )}
          {stage === 'test' && (
            <div className="cloud-actions">
              {!canFinish && (
                <button
                  type="button"
                  className="button primary"
                  disabled={locked || !canRun}
                  onClick={run}
                >
                  {status?.newest ? 'Try again' : 'Make my first backup'}
                </button>
              )}
              {canFinish && (
                <>
                  {scheduleControl}
                  <button
                    type="button"
                    className="button primary"
                    disabled={locked}
                    onClick={() => setStage(null)}
                  >
                    Finish
                  </button>
                </>
              )}
              {canCheck && (
                <button
                  type="button"
                  className="button"
                  disabled={locked}
                  onClick={recheck}
                >
                  Check again
                </button>
              )}
              {details?.action === 'chooseFolder' && (
                <button
                  type="button"
                  className="button"
                  onClick={() => setStage('folder')}
                >
                  Choose folder
                </button>
              )}
              {state === 'savedUnconfirmed' && !checked && (
                <button
                  type="button"
                  className="button"
                  onClick={() => setChecked(true)}
                >
                  How to check
                </button>
              )}
            </div>
          )}
          {detecting && <p role="status">Checking OneDrive…</p>}
          {setupError && <p role="alert">{setupError}</p>}
          <button
            type="button"
            className="button"
            disabled={locked || detecting}
            onClick={() => setStage(null)}
          >
            {stage === 'test' ? 'Close setup' : 'Not now'}
          </button>
        </section>
      )}
      {model.error && <p role="alert">{model.error}</p>}
      {details && (
        <details>
          <summary>Details</summary>
          <p>{details.code}</p>
        </details>
      )}
      {state === 'savedUnconfirmed' && checked && status?.newest && (
        <div className="cloud-check">
          <p>
            On onedrive.com, open <strong>{status.newest.name}</strong> and
            check for both the database and manifest.
          </p>
          {status.userConfirmedAt ? (
            <p>
              You checked this backup on {timestamp(status.userConfirmedAt)}.
            </p>
          ) : (
            <button
              type="button"
              className="button"
              disabled={locked}
              onClick={() => {
                const name = status.newest?.name;
                if (name)
                  void model.perform(() => api.cloudBackupConfirm(name));
              }}
            >
              I checked it
            </button>
          )}
        </div>
      )}
      <dl className="cloud-facts">
        <div>
          <dt>Last safe backup</dt>
          <dd>
            {status?.lastSafeAt ? timestamp(status.lastSafeAt) : 'None yet'}
          </dd>
        </div>
        <div>
          <dt>Where</dt>
          <dd>
            {status?.folder ? (
              <>
                OneDrive
                <BackupPath path={status.folder} label="cloud backup folder" />
              </>
            ) : (
              'No folder selected'
            )}
          </dd>
        </div>
        <div>
          <dt>Signed in as</dt>
          <dd>{status?.accountLabel ?? '—'}</dd>
        </div>
      </dl>
      <div className="cloud-actions" hidden={!!stage}>
        {onRestore && (
          <button type="button" className="button" onClick={() => onRestore()}>
            Restore from OneDrive
          </button>
        )}
        {!!status?.folder && (
          <>
            {!canCheck && (
              <button
                type="button"
                className="button"
                disabled={locked}
                onClick={recheck}
              >
                Check again
              </button>
            )}
            {(state === 'uploading' || state === 'savedUnconfirmed') && (
              <button
                type="button"
                className="button"
                disabled={locked}
                onClick={run}
              >
                Back up now
              </button>
            )}
            <button
              type="button"
              className="button cloud-text-button"
              disabled={locked}
              onClick={start}
            >
              Change folder
            </button>
            {state !== 'oneDriveMissing' &&
              details?.action !== 'chooseFolder' &&
              scheduleControl}
          </>
        )}
      </div>
      {state === 'backingUp' && (
        <ol className="cloud-progress" aria-label="Backup progress">
          {progressSteps.map(([step, label]) => (
            <li
              key={step}
              aria-current={
                (model.progress ?? status?.progress) === step
                  ? 'step'
                  : undefined
              }
            >
              {label}
            </li>
          ))}
        </ol>
      )}
      {!!status?.history.length && (
        <div className="cloud-history">
          <h4>Recent backups</h4>
          <p>{size(status.totalBytes)} total in the backup folder.</p>
          <ul>
            {status.history.map((entry) => (
              <li key={entry.directory}>
                {onRestore ? (
                  <button
                    type="button"
                    className="button cloud-text-button"
                    onClick={() => onRestore(entry)}
                  >
                    {timestamp(entry.createdAt)}
                  </button>
                ) : (
                  <time dateTime={entry.createdAt}>
                    {timestamp(entry.createdAt)}
                  </time>
                )}
                <span>{size(entry.databaseBytes)}</span>
                <span data-tone={tones[entry.state]}>
                  {entry.state === 'safe'
                    ? '✓ Safe'
                    : entry.state === 'savedUnconfirmed'
                      ? 'Saved, not confirmed'
                      : entry.state === 'problem'
                        ? 'Problem'
                        : 'Uploading'}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
