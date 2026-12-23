import { useRef, useState } from 'react';
import type {
  AppUpdate,
  AppUpdateService,
} from '../../../../../packages/contracts';
import { Button } from '../../components/FormControls';
import { Icon } from '../../components/Icon';
import { ErrorBanner } from '../../components/ui';
import { errorMessage } from '../../lib/money';
import { isBackupFolderMissing } from './backupErrors';

export function AppUpdates({
  service,
  blocked,
  onBusy,
  onOpenBackupSettings,
}: {
  service: AppUpdateService;
  blocked: boolean;
  onBusy: (value: boolean) => void;
  onOpenBackupSettings?: () => void;
}) {
  const [offer, setOffer] = useState<AppUpdate | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const running = useRef(false);

  async function run(action: 'check' | 'install') {
    if (blocked || running.current) return;
    running.current = true;
    setBusy(true);
    onBusy(true);
    setError(null);
    try {
      if (action === 'check') {
        setMessage('Checking for updates…');
        const found = await service.check();
        setOffer(found);
        setMessage(
          found
            ? `Version ${found.version} is available.`
            : 'You have the latest version.',
        );
      } else {
        await service.install(setMessage);
      }
    } catch (cause) {
      setError(errorMessage(cause));
      setMessage(
        action === 'install'
          ? 'The update was not installed. Your data is unchanged.'
          : 'Could not check for updates. Check the internet and try again.',
      );
    } finally {
      running.current = false;
      setBusy(false);
      onBusy(false);
    }
  }

  return (
    <section
      id="settings-updates"
      tabIndex={-1}
      className="settings-box"
      aria-labelledby="settings-updates-heading"
    >
      <h2 id="settings-updates-heading">App Updates</h2>
      <p className="settings-note">
        The app checks every update before it installs it, and saves a backup
        first.
      </p>
      {blocked && !busy && (
        <p role="status">Finish your work before updating.</p>
      )}
      <ErrorBanner message={error} />
      {onOpenBackupSettings && !busy && isBackupFolderMissing(error) && (
        <div className="settings-actions">
          <Button onClick={onOpenBackupSettings}>
            <Icon name="settings" /> Open Backup Settings
          </Button>
        </div>
      )}
      <div className="settings-actions">
        <Button disabled={busy || blocked} onClick={() => void run('check')}>
          <Icon name="search" /> Check for updates
        </Button>
        {offer && (
          <Button
            kind="main"
            disabled={busy || blocked}
            onClick={() => void run('install')}
          >
            <Icon name="archive" /> Back up and install {offer.version}
          </Button>
        )}
      </div>
      <p className="backup-feedback" role="status">
        {message}
      </p>
      {offer?.notes && (
        <details>
          <summary>What is new in {offer.version}</summary>
          <p>{offer.notes}</p>
        </details>
      )}
    </section>
  );
}
