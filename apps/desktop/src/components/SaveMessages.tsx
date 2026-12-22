import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

const SAVED_MS = 4000;

type Toasts = {
  /** Shows for 4 seconds, for example "Receipt saved · ₹5,000.00 · Party". */
  saved: (message: string) => void;
  /** Stays until closed. Say what to do next; "Not saved." is added in front. */
  notSaved: (message: string) => void;
  /** Takes the message away, for example when the user discards the form. */
  clear: () => void;
};
type Toast = { id: number; saved: boolean; message: string };

const ToastContext = createContext<Toasts | null>(null);

export function useToast(): Toasts {
  const toasts = useContext(ToastContext);
  // A lost save message must show up in tests, not stay silent at the shop.
  if (!toasts) throw new Error('useToast needs a ToastProvider above it');
  return toasts;
}

/** Holds the one message of the app, above the pages, so it survives a page change. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null);
  const lastId = useRef(0);
  const cameFrom = useRef<HTMLElement | null>(null);
  const toasts = useMemo<Toasts>(() => {
    const show = (saved: boolean, message: string) =>
      setToast({ id: ++lastId.current, saved, message });
    return {
      saved: (message) => show(true, message),
      notSaved: (message) => show(false, message),
      clear: () => setToast(null),
    };
  }, []);

  useEffect(() => {
    if (!toast?.saved) return;
    const timer = setTimeout(() => setToast(null), SAVED_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  function close() {
    setToast(null);
    if (cameFrom.current?.isConnected) cameFrom.current.focus();
    cameFrom.current = null;
  }

  return (
    <ToastContext.Provider value={toasts}>
      {children}
      <div className="toast-region">
        {/* Always on the page, so screen readers read a new saved message. */}
        <div aria-live="polite">
          {toast?.saved && (
            <p key={toast.id} className="toast toast--saved">
              <span aria-hidden="true">✓</span>
              <span>{toast.message}</span>
            </p>
          )}
        </div>
        {toast && !toast.saved && (
          <div
            key={toast.id}
            role="alert"
            className="toast toast--not-saved"
            onFocus={(event) => {
              if (event.relatedTarget instanceof HTMLElement)
                cameFrom.current = event.relatedTarget;
            }}
            onKeyDown={(event) => {
              // Esc closes the message only while the focus is on it.
              // Anywhere else Esc keeps meaning Back.
              if (event.key !== 'Escape') return;
              event.preventDefault();
              event.stopPropagation();
              close();
            }}
          >
            <span aria-hidden="true">✕</span>
            <span>Not saved. {toast.message}</span>
            <button type="button" aria-label="Close message" onClick={close}>
              ×
            </button>
          </div>
        )}
      </div>
    </ToastContext.Provider>
  );
}

/** Save bar line. Pass null as soon as the user changes something again. */
export function LastSaved({ record }: { record: string | null }) {
  return record ? <p className="last-saved">Last saved: {record}</p> : null;
}
