import { useCallback, useEffect, useRef, useState } from 'react';
import { isTauri } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { errorMessage } from '../../lib/money';

export function useWindowCloseProtection({
  dirty,
  busy,
  flushDraft,
  onUnavailable,
  beforeClose,
}: {
  dirty: boolean;
  busy: boolean;
  flushDraft: () => Promise<void> | undefined;
  onUnavailable: (warning: string) => void;
  beforeClose?: () => Promise<void>;
}) {
  const [closeDialog, setCloseDialog] = useState(false);
  const [closing, setClosing] = useState(false);
  const [closeError, setCloseError] = useState<string | null>(null);
  // The native listener stays registered while invoice state changes.
  const closeState = useRef({ dirty, busy });
  closeState.current = { dirty, busy };
  const permitClose = useRef(false);
  const cloudClose = useRef(beforeClose);
  cloudClose.current = beforeClose;
  const finishing = useRef(false);
  const [savingCloud, setSavingCloud] = useState(false);

  const finishClose = useCallback(async () => {
    if (finishing.current) return;
    finishing.current = true;
    try {
      const run = cloudClose.current;
      if (run) {
        let deadline: ReturnType<typeof setTimeout> | undefined;
        const announcement = setTimeout(() => setSavingCloud(true), 200);
        try {
          await Promise.race([
            Promise.resolve().then(run),
            new Promise<void>((resolve) => {
              deadline = setTimeout(resolve, 20_000);
            }),
          ]);
        } catch {
          // Backup errors are shown in Settings and cannot prevent closing.
        } finally {
          clearTimeout(announcement);
          clearTimeout(deadline);
          setSavingCloud(false);
        }
      }
      permitClose.current = true;
      await getCurrentWindow().close();
    } catch (cause) {
      permitClose.current = false;
      throw cause;
    } finally {
      finishing.current = false;
    }
  }, []);
  useEffect(() => {
    if (!isTauri()) return;
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void getCurrentWindow()
      .onCloseRequested((event) => {
        if (permitClose.current) return;
        if (finishing.current) {
          event.preventDefault();
          return;
        }
        if (closeState.current.dirty || closeState.current.busy) {
          event.preventDefault();
          setCloseError(null);
          setCloseDialog(true);
          return;
        }
        if (cloudClose.current) {
          event.preventDefault();
          void finishClose().catch((cause) =>
            onUnavailable(`Unable to close safely: ${errorMessage(cause)}`),
          );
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
  }, [finishClose, onUnavailable]);

  // The save it waited for is done and nothing else is unsaved.
  useEffect(() => {
    if (!dirty && !busy && !closing) setCloseDialog(false);
  }, [dirty, busy, closing]);

  async function keepDraftAndClose() {
    setClosing(true);
    setCloseError(null);
    try {
      await flushDraft();
      await finishClose();
    } catch (cause) {
      setCloseError(`Unable to close safely: ${errorMessage(cause)}`);
    } finally {
      setClosing(false);
    }
  }

  return {
    closeDialog,
    setCloseDialog,
    closing,
    savingCloud,
    closeError,
    keepDraftAndClose,
  };
}
