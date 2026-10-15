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
  Bootstrap,
  Invoice,
  InvoiceInput,
  Totals,
} from '../../../../../packages/contracts';
import App from '../../app/App';
import { InvoiceEditor } from './InvoiceEditor';

const party = {
  id: 'p1',
  name: 'Synthetic Party',
  address: '',
  phone: '',
  outstandingPaise: '0',
};
const item = {
  id: 'i1',
  name: 'Synthetic Item',
  unit: 'pcs',
  saleRatePaise: '420',
  qtyPrecision: 0,
  brand: '',
  packing: '',
};
const business = {
  id: 'b1',
  name: 'Synthetic Business',
  address: '',
  phone: '',
};
const totals: Totals = {
  lines: [
    {
      itemId: 'i1',
      itemName: item.name,
      unit: 'pcs',
      brand: '',
      packing: '',
      packs: '',
      qty: '25',
      finalQty: '25',
      ratePaise: '420',
      amountPaise: '10500',
    },
  ],
  subtotalPaise: '10500',
  discountPaise: '0',
  totalPaise: '10500',
  receivedPaise: '0',
  balancePaise: '10500',
};
const record: Invoice = {
  ...totals,
  id: 'inv1',
  invoiceNumber: 'XL/2026-27/0001',
  invoiceDate: '2026-10-15',
  dueDate: null,
  notes: '',
  partyId: party.id,
  partyName: party.name,
  partyPhone: '',
  partyAddress: '',
  business,
  revision: 1,
  status: 'ISSUED',
};
const draft: InvoiceInput = {
  idempotencyKey: 'same-key-after-retry',
  partyId: party.id,
  invoiceDate: '2026-10-15',
  dueDate: null,
  notes: '',
  lines: [{ itemId: item.id, packs: '', qty: '25', ratePaise: '420' }],
  discount: { kind: 'AMOUNT', value: '0' },
  receivedPaise: '0',
  paymentMethod: 'Cash',
};
function makeApi(overrides: Partial<BillingApi> = {}): BillingApi {
  const bootstrap: Bootstrap = {
    business,
    parties: [party],
    items: [item],
    invoices: [],
    draft: null,
  };
  return {
    bootstrap: vi.fn().mockResolvedValue(bootstrap),
    saveBusiness: vi.fn().mockResolvedValue(business),
    createParty: vi.fn().mockResolvedValue(party),
    createItem: vi.fn().mockResolvedValue(item),
    lastRate: vi.fn().mockResolvedValue(null),
    previewInvoice: vi.fn().mockResolvedValue(totals),
    createInvoice: vi.fn().mockResolvedValue(record),
    getInvoice: vi.fn().mockResolvedValue(record),
    saveDraft: vi.fn().mockResolvedValue(undefined),
    clearDraft: vi.fn().mockResolvedValue(undefined),
    health: vi.fn().mockResolvedValue({
      integrity: 'ok',
      foreignKeyViolations: 0,
      schemaVersion: 1,
      databasePath: 'synthetic-only.db',
    }),
    ...overrides,
  };
}
function renderEditor(
  api: BillingApi,
  initialDraft: InvoiceInput | null = draft,
) {
  const saved = vi.fn();
  const view = render(
    <InvoiceEditor
      api={api}
      parties={[party, { ...party, id: 'p2', name: 'Second Synthetic Party' }]}
      items={[item]}
      initialDraft={initialDraft}
      onParty={vi.fn()}
      onItem={vi.fn()}
      onDirty={vi.fn()}
      onBusy={vi.fn()}
      onSaved={saved}
      onCancel={vi.fn()}
    />,
  );
  return { saved, ...view };
}
describe('invoice editor safety', () => {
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
  it('keeps invoice contents and the same request key after failure, and ignores repeated Save while pending', async () => {
    const user = userEvent.setup();
    let rejectSave: (reason: Error) => void = () => undefined;
    const create = vi
      .fn<BillingApi['createInvoice']>()
      .mockImplementationOnce(
        () =>
          new Promise((_resolve, reject) => {
            rejectSave = reject;
          }),
      )
      .mockResolvedValue(record);
    const api = makeApi({ createInvoice: create });
    const { saved } = renderEditor(api);
    await user.click(screen.getByRole('button', { name: /Save invoice/ }));
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    fireEvent.keyDown(window, { key: 'F8' });
    fireEvent.keyDown(window, { key: 'F8' });
    expect(create).toHaveBeenCalledTimes(1);
    await act(async () => rejectSave(new Error('Database is locked. Retry.')));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Database is locked',
    );
    expect(screen.getByRole('textbox', { name: 'Qty 1' })).toHaveValue('25');
    expect(screen.getByRole('textbox', { name: 'Rate 1' })).toHaveValue('4.20');
    await user.click(screen.getByRole('button', { name: /Save invoice/ }));
    await waitFor(() => expect(saved).toHaveBeenCalledWith(record, false));
    expect(create).toHaveBeenCalledTimes(2);
    expect(create.mock.calls[0][0].idempotencyKey).toBe('same-key-after-retry');
    expect(create.mock.calls[1][0].idempotencyKey).toBe(
      create.mock.calls[0][0].idempotencyKey,
    );
    expect(api.clearDraft).not.toHaveBeenCalled();
  });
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
    await user.click(screen.getByRole('button', { name: 'Sales' }));
    expect(
      screen.getByRole('dialog', { name: 'Discard unsaved invoice?' }),
    ).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'F8' });
    await user.click(screen.getByRole('button', { name: 'Continue editing' }));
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
});
