import { useRef, useState } from 'react';
import type { UpdatePreviewService } from '../../../../../packages/contracts';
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
      action === 'check'
        ? 'Checking signed test release…'
        : 'Preparing preview…',
    );
    checkButton.current?.focus();
    try {
      if (action === 'check') {
        setOffer(await service.check());
        setMessage(
          'Signed test release available. No installation will occur.',
        );
      } else if (selected && action === 'later') {
        await service.dismiss(selected.id);
        setMessage('Update deferred. Nothing is scheduled.');
      } else if (selected) {
        await service.confirm(selected.id);
        setMessage(
          'Preview complete: backup and recovery copy verified. Nothing installed.',
        );
      }
    } catch (cause) {
      setError(errorMessage(cause));
      setMessage(
        'Preview stopped. Billing remains available. Check again to retry.',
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
      className="card settings-card"
      aria-labelledby="settings-updates-heading"
    >
      <h2 id="settings-updates-heading">App Updates</h2>
      <p className="muted">
        Development preview only. Uses a signed synthetic release; does not
        download or install an update.
      </p>
      <ErrorBanner message={error} />
      <button
        ref={checkButton}
        type="button"
        className="button"
        aria-disabled={busy || blocked || undefined}
        onClick={() => void run('check')}
      >
        Check for updates
      </button>
      <p role="status">{message}</p>
      {offer && (
        <>
          <p>Version {offer.version} — synthetic preview</p>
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
              Update now (preview)
            </button>
          </div>
        </>
      )}
    </section>
  );
}
