import { useCallback, useEffect, useState } from 'react';
import { errorMessage } from '../../lib/money';

/**
 * One read for one part of Home. A late answer of an older `read` (another day
 * or another shop file) never shows. "Again" keeps the old value until the new
 * one is here. A read in many steps can stop when it is not `wanted` any more.
 */
export function useRead<T>(read: (wanted: () => boolean) => Promise<T>) {
  const [state, setState] = useState<{
    value: T | null;
    error: string | null;
    of: ((wanted: () => boolean) => Promise<T>) | null;
  }>({ value: null, error: null, of: null });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    Promise.resolve()
      .then(() => read(() => active))
      .then((value) => active && setState({ value, error: null, of: read }))
      .catch(
        (cause) =>
          active &&
          setState((before) => ({
            value: before.of === read ? before.value : null,
            error: errorMessage(cause),
            of: read,
          })),
      );
    return () => {
      active = false;
    };
  }, [read, attempt]);
  const current = state.of === read;
  return {
    value: current ? state.value : null,
    error: current ? state.error : null,
    loading: !current,
    again: useCallback(() => setAttempt((count) => count + 1), []),
  };
}
