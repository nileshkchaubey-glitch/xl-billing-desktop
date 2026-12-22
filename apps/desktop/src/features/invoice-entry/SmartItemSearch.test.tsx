import { createRef } from 'react';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import type { Item } from '../../../../../packages/contracts';
import { ToastProvider } from '../../components/SaveMessages';
import { InvoiceEditor, type EditorHandle } from './InvoiceEditor';
import { draft, item, makeApi, party } from './InvoiceEditor.fixtures';

const items: Item[] = [
  { ...item, id: 'large', name: 'Synthetic Cotton 500ml' },
  { ...item, id: 'small', name: 'Synthetic Cotton 250ml' },
  { ...item, id: 'grams', name: 'Synthetic Cotton 250g' },
];
function setup(api = makeApi(), catalog = items) {
  const editor = createRef<EditorHandle>();
  const props = {
    api,
    parties: [party],
    items: catalog,
    initialDraft: {
      ...draft,
      lines: [{ ...draft.lines[0], itemId: '', ratePaise: '4321' }],
    },
    onParty: vi.fn(),
    onItem: vi.fn(),
    onDirty: vi.fn(),
    onBusy: vi.fn(),
    onSaved: vi.fn(),
    onCancel: vi.fn(),
  };
  return {
    ...render(<InvoiceEditor ref={editor} {...props} />, {
      wrapper: ToastProvider,
    }),
    api,
    editor,
    props,
  };
}
it('searches without writes or rate lookup, then explicit typo selection uses the existing ID and protects manual rate', async () => {
  const user = userEvent.setup();
  let finishRate: (rate: string) => void = () => undefined;
  const api = makeApi({
    lastRate: vi.fn().mockImplementation(
      () =>
        new Promise<string>((resolve) => {
          finishRate = resolve;
        }),
    ),
  });
  const { editor } = setup(api);
  await act(async () => {
    await editor.current!.flushDraft();
  });
  vi.mocked(api.saveDraft).mockClear();
  const input = screen.getByRole('combobox', { name: 'Item 1' });
  await user.type(input, '250ml cottn');
  expect(
    within(screen.getByRole('listbox')).getAllByRole('option'),
  ).toHaveLength(1);
  expect(
    within(screen.getByRole('listbox')).getByRole('option'),
  ).toHaveTextContent('Synthetic Cotton 250ml');
  expect(screen.getByLabelText('Rate 1')).toHaveValue('43.21');
  expect(screen.getByRole('combobox', { name: 'Party' })).toHaveValue(
    party.name,
  );
  // The existing dirty draft may autosave after its debounce while the user
  // types. Searching must not change the persisted Item identity or rate.
  for (const [saved] of vi.mocked(api.saveDraft).mock.calls) {
    expect(saved).toEqual(
      expect.objectContaining({
        idempotencyKey: draft.idempotencyKey,
        lines: [expect.objectContaining({ itemId: '', ratePaise: '4321' })],
      }),
    );
  }
  expect(api.lastRate).not.toHaveBeenCalled();
  expect(api.itemRateHistory).not.toHaveBeenCalled();
  expect(api.createItem).not.toHaveBeenCalled();
  expect(api.createInvoice).not.toHaveBeenCalled();
  expect(api.clearDraft).not.toHaveBeenCalled();
  await user.keyboard('{Enter}');
  expect(screen.getByLabelText('Packs 1')).toHaveFocus();
  expect(api.lastRate).toHaveBeenCalledExactlyOnceWith(party.id, 'small');
  await user.clear(screen.getByLabelText('Rate 1'));
  await user.type(screen.getByLabelText('Rate 1'), '88.88');
  await act(async () => finishRate('9999'));
  expect(screen.getByLabelText('Rate 1')).toHaveValue('88.88');
  await act(async () => {
    await editor.current!.flushDraft();
  });
  expect(api.saveDraft).toHaveBeenLastCalledWith(
    expect.objectContaining({
      idempotencyKey: draft.idempotencyKey,
      partyId: party.id,
      lines: [expect.objectContaining({ itemId: 'small', ratePaise: '8888' })],
    }),
  );
});
it('retains arrows, Escape, Shift+Tab, Tab and mouse selection with ranked results', async () => {
  const user = userEvent.setup();
  const { api } = setup();
  const input = screen.getByRole('combobox', { name: 'Item 1' });
  await user.type(input, 'cotton');
  await user.keyboard('{ArrowDown}{ArrowUp}{Escape}');
  expect(input).toHaveFocus();
  expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  expect(api.lastRate).not.toHaveBeenCalled();
  await user.type(input, '250ml cotton');
  await user.tab({ shift: true });
  expect(api.lastRate).not.toHaveBeenCalled();
  await user.click(input);
  await user.type(input, '250ml cotton');
  await user.tab();
  expect(screen.getByLabelText('Packs 1')).toHaveFocus();
  expect(api.lastRate).toHaveBeenLastCalledWith(party.id, 'small');
  await user.click(input);
  await user.type(input, '500ml cotton');
  await user.click(
    screen.getByRole('option', { name: /Synthetic Cotton 500ml/ }),
  );
  expect(screen.getByLabelText('Packs 1')).toHaveFocus();
  expect(api.lastRate).toHaveBeenLastCalledWith(party.id, 'large');
});
it('uses the replacement catalog immediately while a query is open', async () => {
  const user = userEvent.setup();
  const view = setup();
  await user.type(screen.getByRole('combobox', { name: 'Item 1' }), 'cottn');
  view.rerender(
    <InvoiceEditor
      {...view.props}
      items={[{ ...items[0], id: 'replacement', name: 'Replacement Cotton' }]}
    />,
  );
  expect(
    within(screen.getByRole('listbox')).getAllByRole('option'),
  ).toHaveLength(1);
  await user.keyboard('{Enter}');
  await waitFor(() =>
    expect(view.api.lastRate).toHaveBeenCalledWith(party.id, 'replacement'),
  );
});
it('retains explicit quick-create from a matched typo and no-match Enter without creating on search', async () => {
  const user = userEvent.setup();
  const { api } = setup();
  const input = screen.getByRole('combobox', { name: 'Item 1' });
  await user.type(input, 'cottn');
  await user.keyboard('{Alt>}n{/Alt}');
  expect(screen.getByRole('dialog')).toBeVisible();
  expect(screen.getByRole('textbox', { name: 'Item name' })).toHaveValue(
    'cottn',
  );
  expect(api.createItem).not.toHaveBeenCalled();
  await user.keyboard('{Escape}');
  await user.clear(input);
  await user.type(input, 'Missing Synthetic');
  expect(screen.getByText('No matching records')).toBeVisible();
  await user.keyboard('{Enter}');
  expect(screen.getByRole('textbox', { name: 'Item name' })).toHaveValue(
    'Missing Synthetic',
  );
  expect(api.createItem).not.toHaveBeenCalled();
  expect(api.createInvoice).not.toHaveBeenCalled();
});
