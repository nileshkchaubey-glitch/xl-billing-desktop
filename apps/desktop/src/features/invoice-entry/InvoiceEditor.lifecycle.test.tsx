import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BillingApi } from '../../../../../packages/contracts';
import {
  makeApi,
  record,
  renderEditor,
  totals,
} from './InvoiceEditor.fixtures';

describe('invoice editor persistence ordering', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it.each(['F8', 'F9'])(
    'keeps New Sale %s issuing with its original print intent',
    async (key) => {
      const api = makeApi();
      const { saved } = renderEditor(api);
      await act(async () => {
        fireEvent.keyDown(window, { key });
      });
      expect(api.previewInvoice).toHaveBeenCalledOnce();
      expect(api.createInvoice).toHaveBeenCalledOnce();
      expect(saved).toHaveBeenCalledWith(record, key === 'F9');
      expect(api.amendInvoice).not.toHaveBeenCalled();
      expect(api.clearDraft).not.toHaveBeenCalled();
      await act(async () => vi.advanceTimersByTime(1100));
      expect(api.saveDraft).not.toHaveBeenCalled();
    },
  );

  it('finishes an in-flight draft before previewing and issuing the invoice', async () => {
    const operations: string[] = [];
    let finishDraft: () => void = () => undefined;
    const api = makeApi({
      saveDraft: vi.fn().mockImplementation(
        () =>
          new Promise<void>((resolve) => {
            operations.push('draft started');
            finishDraft = () => {
              operations.push('draft finished');
              resolve();
            };
          }),
      ),
      previewInvoice: vi.fn().mockImplementation(async () => {
        operations.push('preview');
        return totals;
      }),
      createInvoice: vi.fn().mockImplementation(async () => {
        operations.push('create');
        return record;
      }),
    });
    const { saved } = renderEditor(api);
    await act(async () => vi.advanceTimersByTime(550));
    expect(api.saveDraft).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Save invoice/ }));
    fireEvent.keyDown(window, { key: 'F8' });
    expect(api.previewInvoice).not.toHaveBeenCalled();
    expect(api.createInvoice).not.toHaveBeenCalled();
    expect(screen.getByRole('textbox', { name: 'Qty 1' })).toBeDisabled();

    await act(async () => finishDraft());
    expect(operations).toEqual([
      'draft started',
      'draft finished',
      'preview',
      'create',
    ]);
    expect(saved).toHaveBeenCalledWith(record, false);
    expect(vi.mocked(api.createInvoice).mock.calls[0][0]).not.toHaveProperty(
      'editorState',
    );
    await act(async () => vi.advanceTimersByTime(1100));
    expect(api.saveDraft).toHaveBeenCalledTimes(1);
  });

  it('flushes the latest raw text after a queued draft without losing notes', async () => {
    let finishDraft: () => void = () => undefined;
    const saveDraft = vi
      .fn<BillingApi['saveDraft']>()
      .mockImplementationOnce(
        () => new Promise<void>((resolve) => (finishDraft = resolve)),
      )
      .mockResolvedValue(undefined);
    const api = makeApi({ saveDraft });
    const { editor } = renderEditor(api);
    await act(async () => vi.advanceTimersByTime(550));
    fireEvent.change(screen.getByRole('textbox', { name: 'Bill date' }), {
      target: { value: '17/' },
    });
    fireEvent.change(screen.getByRole('textbox', { name: 'Rate 1' }), {
      target: { value: '4.' },
    });
    fireEvent.change(
      screen.getByRole('textbox', { name: 'Notes (optional)' }),
      {
        target: { value: 'Synthetic delivery notes' },
      },
    );
    const flushing = editor.current!.flushDraft();
    expect(saveDraft).toHaveBeenCalledTimes(1);

    await act(async () => {
      finishDraft();
      await flushing;
    });
    expect(saveDraft).toHaveBeenCalledTimes(2);
    expect(saveDraft.mock.calls[1][0]).toMatchObject({
      idempotencyKey: 'same-key-after-retry',
      notes: 'Synthetic delivery notes',
      editorState: {
        invoiceDate: '17/',
        lines: [{ rate: '4.' }],
      },
    });
    await act(async () => vi.advanceTimersByTime(1100));
    expect(saveDraft).toHaveBeenCalledTimes(2);
    expect(api.createInvoice).not.toHaveBeenCalled();
  });

  it('waits for the draft queue before discarding and prevents a later draft rewrite', async () => {
    let finishDraft: () => void = () => undefined;
    const api = makeApi({
      saveDraft: vi
        .fn()
        .mockImplementation(
          () => new Promise<void>((resolve) => (finishDraft = resolve)),
        ),
    });
    const { editor, onDirty } = renderEditor(api);
    await act(async () => vi.advanceTimersByTime(550));
    fireEvent.change(
      screen.getByRole('textbox', { name: 'Notes (optional)' }),
      {
        target: { value: 'Synthetic pending edit' },
      },
    );
    const discarding = editor.current!.discard();
    expect(api.clearDraft).not.toHaveBeenCalled();
    await act(async () => {
      finishDraft();
      await discarding;
    });
    expect(api.clearDraft).toHaveBeenCalledTimes(1);
    expect(onDirty).toHaveBeenLastCalledWith(false);
    await act(async () => vi.advanceTimersByTime(1100));
    expect(api.saveDraft).toHaveBeenCalledTimes(1);
    expect(
      window.dispatchEvent(new Event('beforeunload', { cancelable: true })),
    ).toBe(true);
  });

  it('retains fields and unload protection when discarding fails, then allows retry', async () => {
    const api = makeApi({
      clearDraft: vi
        .fn<BillingApi['clearDraft']>()
        .mockRejectedValueOnce(new Error('Synthetic clear failure'))
        .mockResolvedValue(undefined),
    });
    const { editor, onDirty } = renderEditor(api);
    await act(async () => {
      await expect(editor.current!.discard()).rejects.toThrow(
        'Synthetic clear failure',
      );
    });
    expect(onDirty).toHaveBeenLastCalledWith(true);
    expect(screen.getByRole('textbox', { name: 'Qty 1' })).toHaveValue('25');
    expect(
      window.dispatchEvent(new Event('beforeunload', { cancelable: true })),
    ).toBe(false);
    await act(async () => editor.current!.discard());
    expect(onDirty).toHaveBeenLastCalledWith(false);
    expect(api.clearDraft).toHaveBeenCalledTimes(2);
  });
});
