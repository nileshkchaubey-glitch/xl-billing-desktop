import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useWindowCloseProtection } from './useWindowCloseProtection';

const native = vi.hoisted(() => ({
  isTauri: vi.fn(),
  onCloseRequested: vi.fn(),
  close: vi.fn(),
}));
vi.mock('@tauri-apps/api/core', () => ({ isTauri: native.isTauri }));
vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => native,
}));

type CloseEvent = { preventDefault: () => void };
let requestClose: (event: CloseEvent) => void;
let stop: ReturnType<typeof vi.fn<() => void>>;
beforeEach(() => {
  vi.resetAllMocks();
  native.isTauri.mockReturnValue(true);
  native.close.mockResolvedValue(undefined);
  stop = vi.fn<() => void>();
  native.onCloseRequested.mockImplementation(
    (listener: typeof requestClose) => {
      requestClose = listener;
      return Promise.resolve(stop);
    },
  );
});

function renderProtection(dirty = false, busy = false) {
  const flushDraft = vi.fn().mockResolvedValue(undefined);
  const onUnavailable = vi.fn();
  return {
    flushDraft,
    onUnavailable,
    ...renderHook(
      (state) =>
        useWindowCloseProtection({ ...state, flushDraft, onUnavailable }),
      { initialProps: { dirty, busy } },
    ),
  };
}

describe('native invoice close protection', () => {
  it('reads current dirty and busy state without re-registering the listener', async () => {
    const { result, rerender, unmount } = renderProtection();
    const preventDefault = vi.fn();
    act(() => requestClose({ preventDefault }));
    expect(preventDefault).not.toHaveBeenCalled();
    expect(result.current.closeDialog).toBe(false);

    rerender({ dirty: true, busy: false });
    act(() => requestClose({ preventDefault }));
    expect(preventDefault).toHaveBeenCalledTimes(1);
    expect(result.current.closeDialog).toBe(true);
    act(() => result.current.setCloseDialog(false));

    rerender({ dirty: false, busy: true });
    act(() => requestClose({ preventDefault }));
    expect(preventDefault).toHaveBeenCalledTimes(2);
    expect(result.current.closeDialog).toBe(true);
    expect(native.onCloseRequested).toHaveBeenCalledTimes(1);

    await act(async () => undefined);
    unmount();
    expect(stop).toHaveBeenCalledOnce();
  });

  it('unsubscribes when listener registration finishes after unmount', async () => {
    let finishRegistration!: (stop: () => void) => void;
    native.onCloseRequested.mockReturnValue(
      new Promise<() => void>((resolve) => {
        finishRegistration = resolve;
      }),
    );
    const { unmount } = renderProtection(true);
    unmount();
    await act(async () => finishRegistration(stop));
    expect(stop).toHaveBeenCalledOnce();
  });

  it('waits for the latest working draft before allowing native close', async () => {
    const { result, flushDraft } = renderProtection(true);
    let finishDraft!: () => void;
    flushDraft.mockReturnValue(
      new Promise<void>((resolve) => {
        finishDraft = resolve;
      }),
    );
    const preventDefault = vi.fn();
    native.close.mockImplementation(async () => {
      requestClose({ preventDefault });
    });

    let closing!: Promise<void>;
    act(() => {
      closing = result.current.keepDraftAndClose();
    });
    expect(result.current.closing).toBe(true);
    expect(native.close).not.toHaveBeenCalled();
    const preventWhileSaving = vi.fn();
    act(() => requestClose({ preventDefault: preventWhileSaving }));
    expect(preventWhileSaving).toHaveBeenCalledOnce();
    await act(async () => {
      finishDraft();
      await closing;
    });
    expect(native.close).toHaveBeenCalledOnce();
    expect(preventDefault).not.toHaveBeenCalled();
    expect(result.current.closing).toBe(false);
    expect(result.current.closeError).toBeNull();
  });

  it.each(['draft', 'window'] as const)(
    'keeps close protection after a %s failure and permits a successful retry',
    async (failure) => {
      const { result, flushDraft } = renderProtection(true);
      act(() => requestClose({ preventDefault: vi.fn() }));
      if (failure === 'draft')
        flushDraft.mockRejectedValueOnce(new Error('Synthetic draft failure'));
      else
        native.close.mockRejectedValueOnce(
          new Error('Synthetic window failure'),
        );

      await act(async () => result.current.keepDraftAndClose());
      expect(result.current.closing).toBe(false);
      expect(result.current.closeDialog).toBe(true);
      expect(result.current.closeError).toBe(
        `Unable to close safely: Synthetic ${failure} failure`,
      );
      if (failure === 'draft') expect(native.close).not.toHaveBeenCalled();

      const preventDefault = vi.fn();
      act(() => requestClose({ preventDefault }));
      expect(preventDefault).toHaveBeenCalledOnce();
      expect(result.current.closeDialog).toBe(true);
      expect(result.current.closeError).toBeNull();
      await act(async () => result.current.keepDraftAndClose());
      expect(flushDraft).toHaveBeenCalledTimes(2);
      expect(result.current.closeError).toBeNull();
      expect(result.current.closing).toBe(false);
    },
  );

  it('reports unavailable native protection and leaves browser sessions alone', async () => {
    native.onCloseRequested.mockRejectedValueOnce(
      new Error('Synthetic registration failure'),
    );
    const { onUnavailable, unmount } = renderProtection();
    await waitFor(() =>
      expect(onUnavailable).toHaveBeenCalledWith(
        'Window close protection is unavailable. Save your invoice before closing the app.',
      ),
    );
    unmount();
    native.isTauri.mockReturnValue(false);
    renderProtection();
    expect(native.onCloseRequested).toHaveBeenCalledOnce();
  });
});

describe('scheduled backup at close', () => {
  it('waits at most 20 seconds and prevents duplicate close requests', async () => {
    vi.useFakeTimers();
    try {
      const beforeClose = vi.fn().mockReturnValue(new Promise<void>(() => {}));
      const { result } = renderHook(() =>
        useWindowCloseProtection({
          dirty: false,
          busy: false,
          flushDraft: vi.fn(),
          onUnavailable: vi.fn(),
          beforeClose,
        }),
      );
      const preventDefault = vi.fn();
      await act(async () => {
        requestClose({ preventDefault });
        requestClose({ preventDefault });
        await vi.advanceTimersByTimeAsync(200);
      });
      expect(preventDefault).toHaveBeenCalledTimes(2);
      expect(beforeClose).toHaveBeenCalledOnce();
      expect(result.current.savingCloud).toBe(true);
      expect(native.close).not.toHaveBeenCalled();
      await act(async () => vi.advanceTimersByTimeAsync(19_800));
      expect(native.close).toHaveBeenCalledOnce();
      expect(result.current.savingCloud).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});
