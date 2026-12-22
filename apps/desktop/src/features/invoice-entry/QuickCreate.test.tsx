import { createRef, useState } from 'react';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import type {
  BillingApi,
  InvoiceInput,
  Item,
  Party,
} from '../../../../../packages/contracts';
import { ToastProvider } from '../../components/SaveMessages';
import { InvoiceEditor, type EditorHandle } from './InvoiceEditor';
import { draft, item, makeApi, party } from './InvoiceEditor.fixtures';

const working: InvoiceInput = {
  ...draft,
  notes: 'Retain synthetic working values',
  lines: [
    { itemId: item.id, packs: '2', qty: '25', ratePaise: '999' },
    { itemId: item.id, packs: '', qty: '7', ratePaise: '500' },
    { itemId: item.id, packs: '3', qty: '11', ratePaise: '601' },
  ],
};
function subject(api: BillingApi) {
  const editor = createRef<EditorHandle>();
  function Example() {
    const [parties, setParties] = useState<Party[]>([party]);
    const [items, setItems] = useState<Item[]>([item]);
    return (
      <InvoiceEditor
        ref={editor}
        api={api}
        parties={parties}
        items={items}
        initialDraft={working}
        onParty={(p) => setParties((current) => [...current, p])}
        onItem={(i) => setItems((current) => [...current, i])}
        onDirty={vi.fn()}
        onBusy={vi.fn()}
        onSaved={vi.fn()}
        onCancel={vi.fn()}
      />
    );
  }
  render(<Example />, { wrapper: ToastProvider });
  return editor;
}

it('creates only the originating row, retains other inputs and draft key, and focuses Packs after retry', async () => {
  const user = userEvent.setup();
  const created = {
    ...item,
    id: 'new-item',
    name: 'New Synthetic Row Item',
    saleRatePaise: '777',
  };
  const api = makeApi({
    createItem: vi
      .fn()
      .mockRejectedValueOnce(new Error('Synthetic lock'))
      .mockResolvedValue(created),
  });
  const editor = subject(api);
  const row = screen.getByRole('combobox', { name: 'Item 2' });
  await user.click(row);
  await user.type(row, `  ${created.name}  `);
  await user.keyboard('{Alt>}n{/Alt}');
  const dialog = screen.getByRole('dialog', { name: 'Add Item' });
  expect(within(dialog).getByLabelText('Item name')).toHaveValue(created.name);
  expect(within(dialog).getByLabelText('Item name')).toHaveFocus();
  await user.clear(within(dialog).getByLabelText('Sale rate (₹)'));
  await user.type(within(dialog).getByLabelText('Sale rate (₹)'), '7.77');
  await user.click(within(dialog).getByRole('button', { name: 'Create Item' }));
  expect(await within(dialog).findByRole('alert')).toHaveTextContent(
    'Synthetic lock',
  );
  expect(within(dialog).getByLabelText('Item name')).toHaveValue(created.name);
  await user.click(within(dialog).getByRole('button', { name: 'Create Item' }));
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
  );
  await waitFor(() => expect(screen.getByLabelText('Packs 2')).toHaveFocus());
  expect(row).toHaveValue(created.name);
  expect(screen.getByLabelText('Qty 2')).toHaveValue('7');
  expect(screen.getByLabelText('Rate 2')).toHaveValue('7.77');
  expect(screen.getByLabelText('Qty 1')).toHaveValue('25');
  expect(screen.getByLabelText('Rate 1')).toHaveValue('9.99');
  expect(screen.getByLabelText('Packs 3')).toHaveValue('3');
  expect(screen.getByLabelText('Rate 3')).toHaveValue('6.01');
  await act(async () => {
    await editor.current?.flushDraft();
  });
  expect(api.saveDraft).toHaveBeenLastCalledWith(
    expect.objectContaining({
      idempotencyKey: working.idempotencyKey,
      notes: working.notes,
      lines: [
        working.lines[0],
        { ...working.lines[1], itemId: created.id, ratePaise: '777' },
        working.lines[2],
      ],
    }),
  );
  expect(api.createInvoice).not.toHaveBeenCalled();
});

it('cancels to the originating search, reopens fresh for another row and keeps separate Add Party blank', async () => {
  const user = userEvent.setup();
  const api = makeApi();
  const editor = subject(api);
  const row = screen.getByRole('combobox', { name: 'Item 2' });
  await user.click(row);
  await user.type(row, 'Missing Synthetic Row Two');
  await user.keyboard('{Enter}');
  expect(screen.getByLabelText('Item name')).toHaveValue(
    'Missing Synthetic Row Two',
  );
  await user.type(screen.getByLabelText('Item name'), ' edited only in dialog');
  await user.clear(screen.getByLabelText('Unit'));
  await user.type(screen.getByLabelText('Unit'), 'kg');
  await user.click(screen.getByRole('button', { name: 'Cancel' }));
  // Something was changed, so it asks; Esc keeps editing, Discard closes both.
  expect(
    screen.getByRole('dialog', { name: 'Discard changes?' }),
  ).toBeVisible();
  await user.keyboard('{Escape}');
  expect(screen.getByLabelText('Unit')).toHaveValue('kg');
  await user.click(screen.getByRole('button', { name: 'Cancel' }));
  await user.click(screen.getByRole('button', { name: 'Discard' }));
  await waitFor(() => expect(row).toHaveFocus());
  expect(row).toHaveValue('Missing Synthetic Row Two');
  expect(api.createItem).not.toHaveBeenCalled();
  const third = screen.getByRole('combobox', { name: 'Item 3' });
  await user.click(third);
  await user.type(third, 'Fresh Synthetic Row Three');
  await user.keyboard('{Alt>}n{/Alt}');
  expect(screen.getByLabelText('Item name')).toHaveValue(
    'Fresh Synthetic Row Three',
  );
  expect(screen.getByLabelText('Unit')).toHaveValue('pcs');
  await user.keyboard('{Escape}');
  await waitFor(() => expect(third).toHaveFocus());
  await user.click(screen.getByRole('button', { name: '+ Add Party' }));
  expect(screen.getByLabelText('Party name')).toHaveValue('');
  await user.click(screen.getByRole('button', { name: 'Close dialog' }));
  await waitFor(() =>
    expect(screen.getByRole('combobox', { name: 'Party' })).toHaveFocus(),
  );
  await act(async () => {
    await editor.current?.flushDraft();
  });
  const saved = vi.mocked(api.saveDraft).mock.calls.at(-1)![0];
  expect(saved.partyId).toBe(party.id);
  expect(saved.idempotencyKey).toBe(working.idempotencyKey);
  expect(saved.lines[0]).toEqual(working.lines[0]);
  expect(saved.editorState?.lines.map((l) => [l.packs, l.qty, l.rate])).toEqual(
    [
      ['2', '25', '9.99'],
      ['', '7', '5.00'],
      ['3', '11', '6.01'],
    ],
  );
  expect(api.createParty).not.toHaveBeenCalled();
});
