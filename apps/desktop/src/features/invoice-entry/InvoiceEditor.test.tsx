import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type {
  BillingApi,
  InvoiceInput,
} from '../../../../../packages/contracts';
import App from '../../app/App';
import { openPage } from '../../app/testNavigation';
import {
  business,
  draft,
  item,
  makeApi,
  party,
  record,
  renderEditor,
} from './InvoiceEditor.fixtures';

describe('invoice editor safety', () => {
  it('keeps the Party, Item and rate of a filled bill when Enter only moves on', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    renderEditor(api, {
      ...draft,
      partyId: 'p2',
      lines: [{ ...draft.lines[0], ratePaise: '499' }],
    });
    const partyBox = screen.getByRole('combobox', { name: 'Party' });
    expect(partyBox).toHaveFocus();
    expect(partyBox).toHaveValue('Second Synthetic Party');
    await user.keyboard('{Enter}');
    expect(partyBox).toHaveValue('Second Synthetic Party');
    const itemBox = screen.getByRole('combobox', { name: 'Item 1' });
    expect(itemBox).toHaveFocus();
    expect(itemBox).toHaveValue(item.name);
    await user.keyboard('{Enter}');
    expect(screen.getByRole('textbox', { name: 'Packs 1' })).toHaveFocus();
    expect(screen.getByRole('textbox', { name: 'Rate 1' })).toHaveValue('4.99');
    await user.keyboard('{F8}');
    await waitFor(() =>
      expect(api.createInvoice).toHaveBeenCalledWith(
        expect.objectContaining({
          partyId: 'p2',
          lines: [expect.objectContaining({ ratePaise: '499' })],
        }),
      ),
    );
  });

  it('displays DD/MM/YYYY and validates the calendar before sending ISO dates to Rust', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    renderEditor(api);
    const date = screen.getByRole('textbox', { name: 'Bill date' });
    expect(date).toHaveValue('15/10/2026');
    await user.clear(date);
    await user.type(date, '29/02/2026');
    await user.click(screen.getByRole('button', { name: /Save invoice/ }));
    expect(screen.getByRole('alert')).toHaveTextContent('valid calendar date');
    expect(date).toHaveValue('29/02/2026');
    expect(api.createInvoice).not.toHaveBeenCalled();
    await user.clear(date);
    await user.type(date, '29/02/2024');
    await user.click(screen.getByRole('button', { name: /Save invoice/ }));
    await waitFor(() =>
      expect(api.createInvoice).toHaveBeenCalledWith(
        expect.objectContaining({ invoiceDate: '2024-02-29' }),
      ),
    );
  });
  it.each([
    { failure: 'locked', message: 'Database is locked. Retry.' },
    {
      failure: 'disk-full',
      message:
        'The disk is full. Your invoice was not saved. Free disk space and retry.',
    },
  ])(
    'keeps invoice contents and the same request key after $failure, and ignores repeated Save while pending',
    async ({ message }) => {
      const user = userEvent.setup();
      let rejectSave: (reason: Error) => void = () => undefined;
      // Mock persistence verifies the UI boundary; SQLite rollback is tested in Rust.
      let persistedDraft: InvoiceInput | null = structuredClone(draft);
      const create = vi
        .fn<BillingApi['createInvoice']>()
        .mockImplementationOnce(
          () =>
            new Promise((_resolve, reject) => {
              rejectSave = reject;
            }),
        )
        .mockImplementationOnce(async () => {
          persistedDraft = null;
          return record;
        });
      const api = makeApi({
        createInvoice: create,
        saveDraft: vi.fn().mockImplementation(async (input: InvoiceInput) => {
          persistedDraft = structuredClone(input);
        }),
      });
      const { saved, editor, onBusy } = renderEditor(api);
      await act(async () => editor.current!.flushDraft());
      const beforeFailure = structuredClone(persistedDraft);
      await user.click(screen.getByRole('button', { name: /Save invoice/ }));
      await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
      fireEvent.keyDown(window, { key: 'F8' });
      fireEvent.keyDown(window, { key: 'F8' });
      expect(create).toHaveBeenCalledTimes(1);
      await act(async () => rejectSave(new Error(message)));
      expect(await screen.findByRole('alert')).toHaveTextContent(message);
      expect(saved).not.toHaveBeenCalled();
      expect(persistedDraft).toEqual(beforeFailure);
      expect(api.clearDraft).not.toHaveBeenCalled();
      expect(onBusy).toHaveBeenLastCalledWith(false);
      expect(screen.getByRole('combobox', { name: 'Party' })).toHaveValue(
        party.name,
      );
      expect(screen.getByRole('textbox', { name: 'Bill date' })).toHaveValue(
        '15/10/2026',
      );
      expect(screen.getByRole('textbox', { name: 'Packs 1' })).toHaveValue('');
      expect(screen.getByRole('textbox', { name: 'Qty 1' })).toHaveValue('25');
      expect(screen.getByRole('textbox', { name: 'Rate 1' })).toHaveValue(
        '4.20',
      );
      fireEvent.keyDown(window, { key: 'F8' });
      await waitFor(() => expect(saved).toHaveBeenCalledWith(record, false));
      expect(create).toHaveBeenCalledTimes(2);
      expect(create.mock.calls[0][0].idempotencyKey).toBe(
        'same-key-after-retry',
      );
      expect(create.mock.calls[1][0].idempotencyKey).toBe(
        create.mock.calls[0][0].idempotencyKey,
      );
      expect(create.mock.calls[1][0]).toEqual(create.mock.calls[0][0]);
      expect(persistedDraft).toBeNull();
      expect(api.clearDraft).not.toHaveBeenCalled();
    },
  );
  it('does not let a late Party rate response overwrite a manually entered rate', async () => {
    const user = userEvent.setup();
    let resolveRate: (value: string) => void = () => undefined;
    const api = makeApi({
      lastRate: vi.fn().mockImplementation(
        () =>
          new Promise((resolve) => {
            resolveRate = resolve;
          }),
      ),
    });
    renderEditor(api);
    await user.click(screen.getByRole('combobox', { name: 'Item 1' }));
    await user.type(
      screen.getByRole('combobox', { name: 'Item 1' }),
      'Synthetic',
    );
    await user.keyboard('{Enter}');
    const rate = screen.getByRole('textbox', { name: 'Rate 1' });
    await user.clear(rate);
    await user.type(rate, '9.99');
    await act(async () => resolveRate('123'));
    expect(rate).toHaveValue('9.99');
  });
  it('keeps Shift+Tab moving backwards without selecting a lookup result', async () => {
    const user = userEvent.setup();
    renderEditor(makeApi(), null);
    await user.type(
      screen.getByRole('combobox', { name: 'Party' }),
      'Synthetic',
    );
    await user.keyboard('{Shift>}{Tab}{/Shift}');
    expect(screen.getByRole('button', { name: '+ Add Party' })).toHaveFocus();
    expect(screen.getByRole('combobox', { name: 'Party' })).toHaveValue('');
  });
  it('uses Tab to choose Party and Item once and retains the next visible field', async () => {
    const user = userEvent.setup();
    renderEditor(makeApi(), null);
    await user.type(
      screen.getByRole('combobox', { name: 'Party' }),
      'Synthetic',
    );
    await user.tab();
    expect(screen.getByRole('combobox', { name: 'Item 1' })).toHaveFocus();
    await user.type(
      screen.getByRole('combobox', { name: 'Item 1' }),
      'Synthetic',
    );
    await user.tab();
    expect(screen.getByRole('textbox', { name: 'Packs 1' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('textbox', { name: 'Qty 1' })).toHaveFocus();
  });
  it('ignores last-rate responses from a removed row when its index is reused', async () => {
    const user = userEvent.setup();
    const pending: ((value: string) => void)[] = [];
    const api = makeApi({
      lastRate: vi
        .fn()
        .mockImplementation(
          () => new Promise((resolve) => pending.push(resolve)),
        ),
    });
    renderEditor(api, { ...draft, lines: [draft.lines[0], draft.lines[0]] });
    const chooseFirstItem = async () => {
      await user.click(screen.getByRole('combobox', { name: 'Item 1' }));
      await user.type(
        screen.getByRole('combobox', { name: 'Item 1' }),
        'Synthetic',
      );
      await user.keyboard('{Enter}');
    };
    await chooseFirstItem();
    await user.click(screen.getByRole('button', { name: 'Remove row 1' }));
    await chooseFirstItem();
    expect(pending).toHaveLength(2);
    await act(async () => pending[0]('999'));
    expect(screen.getByRole('textbox', { name: 'Rate 1' })).toHaveValue('4.20');
    await act(async () => pending[1]('1234'));
    expect(screen.getByRole('textbox', { name: 'Rate 1' })).toHaveValue(
      '12.34',
    );
  });
  it('invalidates a pending last-rate lookup when the Party changes', async () => {
    const user = userEvent.setup();
    let resolveRate: (value: string) => void = () => undefined;
    const api = makeApi({
      lastRate: vi
        .fn()
        .mockImplementation(
          () => new Promise((resolve) => (resolveRate = resolve)),
        ),
    });
    renderEditor(api);
    await user.click(screen.getByRole('combobox', { name: 'Item 1' }));
    await user.type(
      screen.getByRole('combobox', { name: 'Item 1' }),
      'Synthetic',
    );
    await user.keyboard('{Enter}');
    expect(api.lastRate).toHaveBeenCalledWith('p1', 'i1');
    await user.click(screen.getByRole('combobox', { name: 'Party' }));
    await user.type(screen.getByRole('combobox', { name: 'Party' }), 'Second');
    await user.keyboard('{Enter}');
    await act(async () => resolveRate('999'));
    expect(screen.getByRole('combobox', { name: 'Party' })).toHaveValue(
      'Second Synthetic Party',
    );
    expect(screen.getByRole('textbox', { name: 'Rate 1' })).toHaveValue('4.20');
    expect(screen.queryByText('Last Party rate')).not.toBeInTheDocument();
  });
  it('persists and restores incomplete date and money text alongside the latest invoice edits', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    const { unmount } = renderEditor(api);
    await user.clear(screen.getByRole('textbox', { name: 'Bill date' }));
    await user.type(
      screen.getByRole('textbox', { name: 'Bill date' }),
      '29/02/2026',
    );
    await user.type(
      screen.getByRole('textbox', { name: 'Due date (optional)' }),
      '17/',
    );
    await user.clear(screen.getByRole('textbox', { name: 'Rate 1' }));
    await user.type(screen.getByRole('textbox', { name: 'Rate 1' }), '4.');
    await user.clear(screen.getByRole('textbox', { name: 'Discount' }));
    await user.type(screen.getByRole('textbox', { name: 'Discount' }), '1.234');
    await user.clear(screen.getByRole('textbox', { name: 'Received now (₹)' }));
    await user.type(
      screen.getByRole('textbox', { name: 'Notes (optional)' }),
      'Latest synthetic note',
    );
    await waitFor(() => expect(api.saveDraft).toHaveBeenCalled());
    const stored = vi.mocked(api.saveDraft).mock.calls.at(-1)![0];
    expect(stored.notes).toBe('Latest synthetic note');
    expect(stored.editorState).toMatchObject({
      invoiceDate: '29/02/2026',
      dueDate: '17/',
      lines: [{ itemId: item.id, packs: '', qty: '25', rate: '4.' }],
      discount: '1.234',
      received: '',
    });
    expect(stored.editorState?.lines[0]).not.toHaveProperty('ratePaise');
    unmount();
    renderEditor(api, stored);
    expect(screen.getByRole('textbox', { name: 'Bill date' })).toHaveValue(
      '29/02/2026',
    );
    expect(
      screen.getByRole('textbox', { name: 'Due date (optional)' }),
    ).toHaveValue('17/');
    expect(screen.getByRole('textbox', { name: 'Rate 1' })).toHaveValue('4.');
    expect(screen.getByRole('textbox', { name: 'Discount' })).toHaveValue(
      '1.234',
    );
    expect(
      screen.getByRole('textbox', { name: 'Received now (₹)' }),
    ).toHaveValue('');
    expect(
      screen.getByRole('textbox', { name: 'Notes (optional)' }),
    ).toHaveValue('Latest synthetic note');
    await user.click(screen.getByRole('button', { name: /Save invoice/ }));
    expect(api.createInvoice).not.toHaveBeenCalled();
    expect(screen.getByRole('textbox', { name: 'Rate 1' })).toHaveValue('4.');
    for (const [name, value] of [
      ['Bill date', '15/10/2026'],
      ['Due date (optional)', ''],
      ['Rate 1', '4.20'],
      ['Discount', '0'],
      ['Received now (₹)', '0'],
    ]) {
      const field = screen.getByRole('textbox', { name });
      await user.clear(field);
      if (value) await user.type(field, value);
    }
    await user.click(screen.getByRole('button', { name: /Save invoice/ }));
    await waitFor(() => expect(api.createInvoice).toHaveBeenCalledTimes(1));
    expect(vi.mocked(api.createInvoice).mock.calls[0][0]).not.toHaveProperty(
      'editorState',
    );
  });
  it('advances Packs and Qty with Enter while keeping invoice values unchanged', async () => {
    const user = userEvent.setup();
    renderEditor(makeApi());
    const packs = screen.getByRole('textbox', { name: 'Packs 1' });
    const qty = screen.getByRole('textbox', { name: 'Qty 1' });
    const rate = screen.getByRole('textbox', { name: 'Rate 1' });

    await user.click(packs);
    await user.keyboard('{Enter}');
    expect(qty).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(rate).toHaveFocus();
    expect(packs).toHaveValue('');
    expect(qty).toHaveValue('25');
    expect(rate).toHaveValue('4.20');
    expect(screen.getByTestId('grand-total')).toHaveTextContent('₹105.00');

    await user.keyboard('{Enter}');
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: 'Item 2' })).toHaveFocus(),
    );
  });

  it('preserves text numeric fields on wheel and adds the next item using Enter', async () => {
    const user = userEvent.setup();
    renderEditor(makeApi());
    const qty = screen.getByRole('textbox', { name: 'Qty 1' });
    fireEvent.wheel(qty, { deltaY: -100 });
    expect(qty).toHaveValue('25');
    const rate = screen.getByRole('textbox', { name: 'Rate 1' });
    await user.click(rate);
    await user.keyboard('{Enter}');
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: 'Item 2' })).toHaveFocus(),
    );
    expect(screen.getByTestId('grand-total')).toHaveTextContent('₹105.00');
  });
  it('blocks save shortcuts while an unsaved-navigation dialog is open', async () => {
    const user = userEvent.setup();
    const api = makeApi({
      bootstrap: vi.fn().mockResolvedValue({
        business,
        parties: [party],
        items: [item],
        invoices: [],
        draft,
      }),
    });
    render(<App api={api} />);
    await user.click(
      await screen.findByRole('button', { name: 'Resume draft' }),
    );
    await openPage(user, 'Sale');
    expect(
      screen.getByRole('dialog', { name: 'Discard changes?' }),
    ).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'F8' });
    await user.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect(api.createInvoice).not.toHaveBeenCalled();
    expect(screen.getByRole('textbox', { name: 'Qty 1' })).toHaveValue('25');
  });
  it('shows an honest connection error when opened outside native desktop IPC', async () => {
    render(<App />);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Desktop connection unavailable',
    );
    expect(
      screen.queryByRole('button', { name: /Save invoice/ }),
    ).not.toBeInTheDocument();
  });

  it.each([
    ['New Sale', undefined],
    ['Edit Invoice', record],
  ])(
    'warns about a future bill date on %s, not about a future due date, and never stops the save',
    async (_, editing) => {
      const user = userEvent.setup();
      const api = makeApi({ amendInvoice: vi.fn().mockResolvedValue(record) });
      renderEditor(api, editing ? null : draft, editing);
      const warning = 'This date is in the future. Check it.';
      const change = (name: string, value: string) =>
        fireEvent.change(screen.getByRole('textbox', { name }), {
          target: { value },
        });
      change('Due date (optional)', '31/12/2099');
      expect(screen.queryByText(warning)).not.toBeInTheDocument();
      change('Bill date', '01/12/2099');
      expect(
        screen.getByRole('textbox', { name: 'Bill date' }),
      ).toHaveAccessibleDescription(warning);
      // Also in the Save bar: the date can be scrolled away.
      expect(screen.getByText(`Bill date: ${warning}`)).toBeVisible();
      if (editing) change('Reason for changes', 'Synthetic wrong date');
      await user.keyboard('{F8}');
      await waitFor(() =>
        expect(
          editing ? api.amendInvoice : api.createInvoice,
        ).toHaveBeenCalledOnce(),
      );
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    },
  );
});
