import { useRef, useState } from 'react';
import type { UpdatePreviewService } from '../../../../../packages/contracts';
import { Icon } from '../../components/Icon';
import { ErrorBanner } from '../../components/ui';
import { errorMessage } from '../../lib/money';

export function UpdateSettings({
  service,
  blocked,
  onBusy,
}: {
  service: UpdatePreviewService;
  blocked: boolean;
  onBusy: (value: boolean) => void;
}) {
  const [offer, setOffer] = useState<{ id: string; version: string } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const running = useRef(false);
  const checkButton = useRef<HTMLButtonElement>(null);
  async function run(action: 'check' | 'later' | 'confirm') {
    if (blocked || running.current || (action !== 'check' && !offer)) return;
    const selected = offer;
    running.current = true;
    setBusy(true);
    onBusy(true);
    setOffer(null);
    setError(null);
    setMessage(
      {
        check: 'Checking for updates…',
        later: 'Closing preview…',
        confirm: 'Checking backup…',
      }[action],
    );
    checkButton.current?.focus();
    try {
      if (action === 'check') {
        setOffer(await service.check());
        setMessage('Test update available.');
      } else if (selected && action === 'later') {
        await service.dismiss(selected.id);
        setMessage('Update set aside. Nothing is scheduled.');
      } else if (selected) {
        await service.confirm(selected.id);
        setMessage('Backup and recovery copy checked. No update installed.');
      }
    } catch (cause) {
      setError(errorMessage(cause));
      setMessage('Preview stopped. You can check again.');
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
      className="card settings-card"
      aria-labelledby="settings-updates-heading"
    >
      <h2 id="settings-updates-heading">App Updates</h2>
      <p className="muted">
        Test only. This preview checks your backup without installing an update.
      </p>
      {blocked && !busy && (
        <p role="status">Finish your work before checking for updates.</p>
      )}
      <ErrorBanner message={error} />
      <button
        ref={checkButton}
        type="button"
        className="button"
        aria-disabled={busy || blocked || undefined}
        onClick={() => void run('check')}
      >
        <Icon name="search" /> Check for updates
      </button>
      <p role="status">{message}</p>
      {offer && (
        <>
          <p>Test version {offer.version}</p>
          <div className="dialog-actions">
            <button
              type="button"
              className="button"
              disabled={busy || blocked}
              onClick={() => void run('later')}
            >
              Later
            </button>
            <button
              type="button"
              className="button primary"
              disabled={busy || blocked}
              onClick={() => void run('confirm')}
            >
              <Icon name="archive" /> Preview update
            </button>
          </div>
        </>
      )}
      <details>
        <summary>Update help</summary>
        <p>
          Finish invoice edits, drafts, printing and exports before retrying.
          This test checks a signed sample and creates local backup copies.
        </p>
      </details>
    </section>
  );
}
