import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react';

// #77: list pages remember their search, filters, sort, page and selected
// row while the app is open, so coming back from an invoice shows the same
// list. Nothing is written to disk; the data itself is always reloaded.
type PageStore = Map<string, unknown>;

const PageMemoryContext = createContext<PageStore | null>(null);

export function PageMemoryProvider({ children }: { children: ReactNode }) {
  const store = useRef<PageStore>(new Map()).current;
  return (
    <PageMemoryContext.Provider value={store}>
      {children}
    </PageMemoryContext.Provider>
  );
}

/**
 * Like useState, but the value outlives the page while the app is open.
 * Without a page name, or outside PageMemoryProvider, it is plain useState.
 */
export function usePageMemory<T>(
  page: string | undefined,
  field: string,
  initial: T | (() => T),
): [T, Dispatch<SetStateAction<T>>] {
  const store = useContext(PageMemoryContext);
  const key = page && store ? `${page}:${field}` : null;
  const [value, setValue] = useState<T>(() => {
    if (key && store?.has(key)) return store.get(key) as T;
    const first = initial instanceof Function ? initial() : initial;
    if (key) store?.set(key, first);
    return first;
  });
  // The store is written at once, not after render, so a change made just
  // before the page closes (for example opening an invoice) is kept.
  const remember = useCallback<Dispatch<SetStateAction<T>>>(
    (next) => {
      if (!key || !store) return setValue(next);
      const updated =
        next instanceof Function ? next(store.get(key) as T) : next;
      store.set(key, updated);
      setValue(updated);
    },
    [key, store],
  );
  return [value, remember];
}
