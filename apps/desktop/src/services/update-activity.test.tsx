import { renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { useCoordinatedPrint, useUpdateActivity } from './update-activity';

it('runs editor and invoice work directly and returns its result', async () => {
  const job = renderHook(useUpdateActivity);
  const work = vi.fn(() => 42);
  await expect(job.result.current('invoiceWork', work)).resolves.toBe(42);
  expect(work).toHaveBeenCalledOnce();
});

it('turns a thrown error into a rejected promise', async () => {
  const job = renderHook(useUpdateActivity);
  await expect(
    job.result.current('invoiceWork', () => {
      throw new Error('save failed');
    }),
  ).rejects.toThrow('save failed');
});

it('opens the print dialog directly', () => {
  const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
  const hook = renderHook(() => useCoordinatedPrint(vi.fn()));
  hook.result.current();
  expect(print).toHaveBeenCalledOnce();
  print.mockRestore();
});
