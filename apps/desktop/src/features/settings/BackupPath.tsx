import { useState } from 'react';

/** Preserve the complete path for access and copying; truncate only visually. */
export function BackupPath({ path, label }: { path: string; label: string }) {
  const [feedback, setFeedback] = useState({ path: '', message: '' });
  const [busy, setBusy] = useState(false);
  return (
    <div className="settings-backup-path">
      <span
        className="path-text"
        title={path}
        tabIndex={0}
        aria-label={`${label}: ${path}`}
      >
        {path}
      </span>
      <button
        type="button"
        className="button"
        aria-label={`Copy ${label}`}
        disabled={busy}
        onClick={async () => {
          if (busy) return;
          setBusy(true);
          try {
            await navigator.clipboard.writeText(path);
            setFeedback({ path, message: 'Path copied.' });
          } catch {
            setFeedback({
              path,
              message: 'Could not copy. Select the path text and press Ctrl+C.',
            });
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? 'Copying…' : 'Copy path'}
      </button>
      <span role="status">
        {feedback.path === path ? feedback.message : ''}
      </span>
    </div>
  );
}
