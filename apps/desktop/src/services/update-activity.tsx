import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { errorMessage } from '../lib/money';

export type UpdateActivity = 'editor' | 'invoiceWork' | 'print';
export interface UpdateActivityService {
  begin(activity: UpdateActivity): Promise<string>;
  end(id: string): Promise<void>;
  handOffDownload(url: string, start: () => void): Promise<void>;
}

export const UpdateActivities = createContext<UpdateActivityService | null>(
  null,
);

// Admission must complete before work starts. The lease follows the operation
// even if its screen has already unmounted.
export function useUpdateActivity() {
  const service = useContext(UpdateActivities);
  return useCallback(
    async <T,>(
      kind: UpdateActivity,
      work: () => T | Promise<T>,
    ): Promise<T> => {
      if (!service) return work();
      const id = await service.begin(kind);
      try {
        return await work();
      } finally {
        // An IPC failure leaves the native lease held and preparation refused.
        await service.end(id).catch(() => undefined);
      }
    },
    [service],
  );
}

export function useUpdateSurface(surface: string, kind?: UpdateActivity) {
  const service = useContext(UpdateActivities);
  const [attempt, setAttempt] = useState(0);
  const request = useMemo(
    () => ({ service, kind, surface, attempt }),
    [service, kind, surface, attempt],
  );
  const [admission, setAdmission] = useState<{
    request: typeof request;
    error?: string;
  } | null>(null);
  useEffect(() => {
    const { service, kind } = request;
    if (!service || !kind) return;
    const release = (id: string) => {
      // A missing acknowledgement leaves the native lease held.
      void service.end(id).catch(() => undefined);
    };
    let disposed = false;
    let lease: string | undefined;
    void service.begin(kind).then(
      (id) => {
        if (disposed) release(id);
        else {
          lease = id;
          setAdmission({ request });
        }
      },
      (cause) => {
        if (!disposed) setAdmission({ request, error: errorMessage(cause) });
      },
    );
    return () => {
      disposed = true;
      if (lease) release(lease);
    };
  }, [request]);
  const current = admission?.request === request ? admission : null;
  return {
    ready: !service || !kind || (!!current && !current.error),
    error: current?.error,
    retry: () => setAttempt((value) => value + 1),
  };
}

export function useCsvDownload() {
  const service = useContext(UpdateActivities);
  return useCallback(
    async (csv: string, name: string) => {
      const url = URL.createObjectURL(
        new Blob([csv], { type: 'text/csv;charset=utf-8' }),
      );
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = name;
      try {
        if (service) await service.handOffDownload(url, () => anchor.click());
        else anchor.click();
      } finally {
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    },
    [service],
  );
}

export function useCoordinatedPrint(onError: (message: string) => void) {
  const service = useContext(UpdateActivities);
  const run = useUpdateActivity();
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  return useCallback(() => {
    if (!service) {
      window.print();
      return;
    }
    if (printing) return;
    printing = true;
    void run('print', async () => {
      if (!mounted.current) return;
      let printed!: () => void;
      const completion = new Promise<void>((resolve) => {
        printed = resolve;
      });
      window.addEventListener('afterprint', printed, { once: true });
      try {
        window.print();
        // Never infer completion from a timeout or a React unmount.
        await completion;
      } finally {
        window.removeEventListener('afterprint', printed);
      }
    })
      .catch((cause) => onError(errorMessage(cause)))
      .finally(() => {
        printing = false;
      });
  }, [service, run, onError]);
}

// Only one WebView print dialog can own an afterprint notification.
let printing = false;
