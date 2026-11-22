import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  BillingApi,
  CloudBackupStatus,
  CloudProgress,
} from '../../../../../packages/contracts';
import { errorMessage } from '../../lib/money';

const minute = 60_000;
export const uploadAge = (status: CloudBackupStatus) =>
  status.newest
    ? Math.max(0, Date.now() - Date.parse(status.newest.publishedAt))
    : 0;

export function useCloudBackupStatus(api: BillingApi, enabled: boolean) {
  const [status, setStatus] = useState<CloudBackupStatus | null>(null);
  const [progress, setProgress] = useState<CloudProgress | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const active = useRef(false);
  const running = useRef<string | null>(null);
  const revision = useRef(0);
  const advanceRevision = useCallback(() => ++revision.current, []);

  const refresh = useCallback(async () => {
    if (!enabled || active.current) return;
    const current = advanceRevision();
    try {
      const next = await api.cloudBackupStatus();
      if (revision.current === current && next) setStatus(next);
    } catch (cause) {
      if (revision.current === current) {
        setStatus(null);
        setError(errorMessage(cause));
      }
    }
  }, [advanceRevision, api, enabled]);

  useEffect(() => {
    if (!enabled) return;
    void refresh();
    window.addEventListener('focus', refresh);
    return () => {
      advanceRevision();
      window.removeEventListener('focus', refresh);
    };
  }, [advanceRevision, enabled, refresh]);

  useEffect(() => {
    if (!enabled || busy || !status) return;
    const age = uploadAge(status);
    const delay =
      status.state === 'backingUp'
        ? 5000
        : status.state === 'uploading' && age < 2 * minute
          ? 5000
          : status.state === 'uploading' && age < 15 * minute
            ? 30_000
            : 60_000;
    const timer = window.setTimeout(() => void refresh(), delay);
    return () => window.clearTimeout(timer);
  }, [busy, enabled, refresh, status]);

  useEffect(() => {
    if (!enabled || !api.cloudBackupSubscribe) return;
    let stopped = false;
    let unsubscribe: (() => void) | undefined;
    void api
      .cloudBackupSubscribe((id, stage) => {
        if (!stopped && running.current === id) setProgress(stage);
      })
      .then((cleanup) => {
        if (stopped) cleanup();
        else unsubscribe = cleanup;
      })
      .catch(() => {});
    return () => {
      stopped = true;
      unsubscribe?.();
    };
  }, [api, enabled]);

  async function perform(action: () => Promise<CloudBackupStatus>) {
    if (active.current) return null;
    active.current = true;
    advanceRevision();
    setBusy(true);
    setError(null);
    try {
      const next = await action();
      setStatus(next);
      return next;
    } catch (cause) {
      setError(errorMessage(cause));
      return null;
    } finally {
      active.current = false;
      setBusy(false);
    }
  }

  async function run() {
    if (active.current) return null;
    const id = window.crypto.randomUUID();
    running.current = id;
    try {
      const result = await perform(() => api.cloudBackupRun(id));
      if (!result) await refresh();
      return result;
    } finally {
      running.current = null;
      setProgress(null);
    }
  }

  return { status, refresh, perform, run, error, busy, progress };
}

export type CloudBackupModel = ReturnType<typeof useCloudBackupStatus>;
