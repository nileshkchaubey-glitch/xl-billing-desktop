import { useCallback } from 'react';
import { errorMessage } from '../lib/money';

// These hooks once told an old custom updater (removed in #42) when billing,
// print or CSV work was running. Now they only run the work directly.
// Kept as small helpers so feature code did not change.
export type UpdateActivity = 'editor' | 'invoiceWork' | 'print';

/** Runs the work and returns its result as a promise. */
export function useUpdateActivity() {
  return useCallback(
    async <T,>(_kind: UpdateActivity, work: () => T | Promise<T>): Promise<T> =>
      work(),
    [],
  );
}

/** Starts a browser download of the CSV text. */
export function useCsvDownload() {
  return useCallback(async (csv: string, name: string) => {
    const url = URL.createObjectURL(
      new Blob([csv], { type: 'text/csv;charset=utf-8' }),
    );
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = name;
    try {
      anchor.click();
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }, []);
}

/** Opens the print dialog and reports a failure to open it. */
export function useCoordinatedPrint(onError: (message: string) => void) {
  return useCallback(() => {
    try {
      window.print();
    } catch (cause) {
      onError(errorMessage(cause));
    }
  }, [onError]);
}
