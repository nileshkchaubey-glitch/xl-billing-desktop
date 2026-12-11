import {
  act,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react';
import { useState, type ReactNode } from 'react';
import { expect, it, vi } from 'vitest';
import {
  UpdateActivities,
  useCoordinatedPrint,
  useUpdateActivity,
  useUpdateSurface,
} from './update-activity';

function fixture() {
  const service = {
    begin: vi.fn().mockResolvedValue('lease-1'),
    end: vi.fn().mockResolvedValue(undefined),
    handOffDownload: vi.fn().mockResolvedValue(undefined),
  };
  const wrapper = ({ children }: { children: ReactNode }) => (
    <UpdateActivities.Provider value={service}>
      {children}
    </UpdateActivities.Provider>
  );
  return { service, wrapper };
}

it('admits a clean editor before rendering and keeps its lease after editing', async () => {
  const { service, wrapper } = fixture();
  let admit!: (id: string) => void;
  service.begin.mockImplementationOnce(
    () =>
      new Promise<string>((resolve) => {
        admit = resolve;
      }),
  );
  function Editor() {
    const { ready } = useUpdateSurface('new', 'editor');
    const [notes, setNotes] = useState('');
    return ready ? (
      <input
        aria-label="Notes"
        value={notes}
        onChange={(event) => setNotes(event.target.value)}
      />
    ) : (
      <p>Opening editor</p>
    );
  }
  const ui = render(<Editor />, { wrapper });
  expect(service.begin).toHaveBeenCalledWith('editor');
  expect(screen.queryByLabelText('Notes')).toBeNull();
  await act(async () => admit('clean-editor'));
  const notes = screen.getByLabelText('Notes');
  const { default: userEvent } = await import('@testing-library/user-event');
  await userEvent.setup().type(notes, 'Synthetic edit');
  expect(notes).toHaveValue('Synthetic edit');
  expect(service.end).not.toHaveBeenCalled();
  ui.unmount();
  expect(service.end).toHaveBeenCalledWith('clean-editor');
});

it('refuses a print surface during preparation and admits it on retry', async () => {
  const { service, wrapper } = fixture();
  service.begin.mockRejectedValueOnce(
    new Error('Wait for the update preview.'),
  );
  const { result, unmount } = renderHook(
    () => useUpdateSurface('detail', 'print'),
    { wrapper },
  );
  await waitFor(() => expect(result.current.error).toMatch(/Wait/));
  expect(result.current.ready).toBe(false);
  act(() => result.current.retry());
  await waitFor(() => expect(result.current.ready).toBe(true));
  unmount();
  expect(service.end).toHaveBeenCalledExactlyOnceWith('lease-1');
});

it('keeps queued invoice and draft work admitted until settlement after unmount', async () => {
  const { service, wrapper } = fixture();
  const { result, unmount } = renderHook(useUpdateActivity, { wrapper });
  let fail!: (error: Error) => void;
  const work = vi.fn(
    () =>
      new Promise<void>((_, reject) => {
        fail = reject;
      }),
  );
  const operation = result.current('invoiceWork', work);
  await waitFor(() => expect(work).toHaveBeenCalledOnce());
  unmount();
  expect(service.end).not.toHaveBeenCalled();
  const rejected = expect(operation).rejects.toThrow('Cancelled');
  fail(new Error('Cancelled'));
  await rejected;
  expect(service.end).toHaveBeenCalledExactlyOnceWith('lease-1');
});

it('holds the print job through afterprint even if the preview closes', async () => {
  const { service, wrapper } = fixture();
  const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
  try {
    const onError = vi.fn();
    const { result, unmount } = renderHook(() => useCoordinatedPrint(onError), {
      wrapper,
    });
    act(() => result.current());
    await waitFor(() => expect(print).toHaveBeenCalledOnce());
    unmount();
    expect(service.end).not.toHaveBeenCalled();
    window.dispatchEvent(new Event('afterprint'));
    await waitFor(() => expect(service.end).toHaveBeenCalledOnce());
    expect(onError).not.toHaveBeenCalled();
  } finally {
    print.mockRestore();
  }
});

it('runs ordinary editor and print work without requiring coordination', async () => {
  const surface = renderHook(() => useUpdateSurface('new', 'editor'));
  expect(surface.result.current.ready).toBe(true);
  const job = renderHook(useUpdateActivity);
  const work = vi.fn(() => 42);
  await expect(job.result.current('invoiceWork', work)).resolves.toBe(42);
  expect(work).toHaveBeenCalledOnce();
});
