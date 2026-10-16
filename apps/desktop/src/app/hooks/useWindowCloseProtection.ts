import { useEffect, useRef, useState } from 'react';
import { isTauri } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { errorMessage } from '../../lib/money';

export function useWindowCloseProtection({
  dirty,
  busy,
  flushDraft,
  onUnavailable,
}: {
  dirty: boolean;
  busy: boolean;
  flushDraft: () => Promise<void> | undefined;
  onUnavailable: (warning: string) => void;
}) {
  const [closeDialog, setCloseDialog] = useState(false);
  const [closing, setClosing] = useState(false);
  const [closeError, setCloseError] = useState<string | null>(null);
  // The native listener stays registered while invoice state changes.
  const closeState = useRef({ dirty, busy });
  closeState.current = { dirty, busy };
  const permitClose = useRef(false);
  useEffect(() => {
    if (!isTauri()) return;
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void getCurrentWindow()
      .onCloseRequested((event) => {
        if (
          !permitClose.current &&
          (closeState.current.dirty || closeState.current.busy)
        ) {
          event.preventDefault();
          setCloseError(null);
          setCloseDialog(true);
        }
      })
      .then((stop) => {
        if (disposed) stop();
        else unlisten = stop;
      })
      .catch(() =>
        onUnavailable(
          'Window close protection is unavailable. Save your invoice before closing the app.',
        ),
      );
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [onUnavailable]);

  async function keepDraftAndClose() {
    setClosing(true);
    setCloseError(null);
    try {
      await flushDraft();
      permitClose.current = true;
      await getCurrentWindow().close();
    } catch (cause) {
      permitClose.current = false;
      setCloseError(`Unable to close safely: ${errorMessage(cause)}`);
    } finally {
      setClosing(false);
    }
  }

  return {
    closeDialog,
    setCloseDialog,
    closing,
    closeError,
    keepDraftAndClose,
  };
}
