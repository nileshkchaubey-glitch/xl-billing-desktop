import { useEffect, useRef, useState } from 'react';
import type {
  SalesColumnKey,
  SalesColumnWidths,
} from '../../../../../packages/contracts';
import { errorMessage } from '../../lib/money';
import {
  clampSalesColumnWidth,
  queueSalesPreferences,
  resolveSalesColumnWidths,
  type SalesPreferencesApi,
} from './salesColumnWidths';

export function useSalesColumnWidths(api: SalesPreferencesApi) {
  const [widths, setWidths] = useState(() => resolveSalesColumnWidths());
  const current = useRef<SalesColumnWidths>({});
  const before = useRef<SalesColumnWidths>({});
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState('Loading column widths…');
  const [failed, setFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const mounted = useRef(false);
  const revision = useRef(0);

  useEffect(() => {
    mounted.current = true;
    let active = true;
    void queueSalesPreferences(api, () => api.getPreferences()).then(
      (preferences) => {
        if (!active) return;
        current.current = preferences.salesColumnWidths ?? {};
        setWidths(resolveSalesColumnWidths(current.current));
        setReady(true);
        setFailed(false);
        setMessage('');
      },
      (cause: unknown) => {
        if (!active) return;
        setFailed(true);
        setMessage(`Column widths could not be loaded. ${errorMessage(cause)}`);
      },
    );
    return () => {
      active = false;
      mounted.current = false;
    };
  }, [api, reload]);

  function persist(snapshot: SalesColumnWidths) {
    const request = ++revision.current;
    setFailed(false);
    setMessage('Saving column widths…');
    void queueSalesPreferences(api, async () => {
      // Read current layout fields at save time, not from a stale Sales render.
      const preferences = await api.getPreferences();
      return api.savePreferences({
        ...preferences,
        salesColumnWidths: snapshot,
      });
    }).then(
      () => {
        if (!mounted.current || revision.current !== request) return;
        setMessage('Column widths saved.');
      },
      (cause: unknown) => {
        if (!mounted.current || revision.current !== request) return;
        setFailed(true);
        setMessage(`Column widths are not saved. ${errorMessage(cause)}`);
      },
    );
  }

  function resize(
    key: SalesColumnKey,
    value: number,
    save = true,
    shown: SalesColumnWidths = {},
  ) {
    if (!ready) return;
    current.current = {
      ...current.current,
      ...shown,
      [key]: clampSalesColumnWidth(key, value),
    };
    setWidths(resolveSalesColumnWidths(current.current));
    if (save) persist({ ...current.current });
  }

  return {
    widths,
    /** Before a drag: back() returns to these widths. */
    mark: () => {
      before.current = current.current;
    },
    back: () => {
      current.current = before.current;
      setWidths(resolveSalesColumnWidths(current.current));
    },
    /** True while the owner has not set the width of this column. */
    free: (key: SalesColumnKey) => current.current[key] === undefined,
    ready,
    message,
    failed,
    resize,
    reset: () => {
      if (!ready) return;
      current.current = {};
      setWidths(resolveSalesColumnWidths());
      persist({});
    },
    retry: () => {
      if (ready) persist({ ...current.current });
      else setReload((value) => value + 1);
    },
  };
}
