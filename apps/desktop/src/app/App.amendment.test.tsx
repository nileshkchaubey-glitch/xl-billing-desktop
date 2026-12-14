import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import type { Invoice } from '../../../../packages/contracts';
import {
  business,
  item,
  makeApi,
  party,
  record,
} from '../features/invoice-entry/InvoiceEditor.fixtures';
import App from './App';
import { openPage, showNavigation } from './testNavigation';

const native = vi.hoisted(() => ({
  isTauri: vi.fn(),
  onCloseRequested: vi.fn(),
  close: vi.fn(),
}));
vi.mock('@tauri-apps/api/core', () => ({ isTauri: native.isTauri }));
vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: () => native }));
beforeEach(() => {
  native.isTauri.mockReturnValue(false);
  native.close.mockResolvedValue(undefined);
  native.onCloseRequested.mockResolvedValue(vi.fn());
});

async function enterEdit(api = makeApi()) {
  const user = userEvent.setup();
  render(<App api={api} />);
  await screen.findByRole('heading', { name: 'New Sale' });
  await openPage(user, 'Sale');
  await user.click(
    screen.getByRole('button', {
      name: `Open invoice ${record.invoiceNumber}`,
    }),
  );
  await user.click(await screen.findByRole('button', { name: 'Edit Invoice' }));
  await screen.findByRole('heading', { name: 'Edit Invoice' });
  // Initial New Sale number preview is outside the amendment lifecycle.
  vi.mocked(api.previewInvoiceNumber).mockClear();
  return user;
}
function editApi(invoice: Invoice = record) {
  return makeApi({
    getInvoice: vi.fn().mockResolvedValue(invoice),
    bootstrap: vi.fn().mockResolvedValue({
      business,
      parties: [party],
      items: [item],
      invoices: [invoice],
      draft: null,
    }),
  });
}
function expectNoNewSaleWrites(api: ReturnType<typeof makeApi>) {
  expect(api.createInvoice).not.toHaveBeenCalled();
  expect(api.saveDraft).not.toHaveBeenCalled();
  expect(api.clearDraft).not.toHaveBeenCalled();
  expect(api.previewInvoiceNumber).not.toHaveBeenCalled();
  expect(api.previewInvoice).not.toHaveBeenCalled();
}

it('opens the shared full-page editor with saved Unicode content, fixed Party/number and amount discount', async () => {
  const existing = {
    ...record,
    revision: 3,
    invoiceDate: '2026-10-18',
    dueDate: '2026-10-30',
    notes: 'साबु · delivery',
    discountPaise: '125',
    lines: [{ ...record.lines[0], packs: '2', qty: '3', ratePaise: '987' }],
  };
  const api = editApi(existing);
  const user = await enterEdit(api);
  expect(
    screen.queryByRole('dialog', { name: 'Edit Invoice' }),
  ).not.toBeInTheDocument();
  const page = screen.getByRole('region', { name: 'Edit Invoice' });
  expect(page).toHaveClass('invoice-workspace');
  expect(page).toHaveTextContent(`${record.invoiceNumber} · Revision 3`);
  expect(screen.getByLabelText('Party')).toHaveValue(party.name);
  expect(screen.getByLabelText('Party')).toHaveAttribute('readonly');
  expect(
    screen.queryByRole('button', { name: /Add Party/ }),
  ).not.toBeInTheDocument();
  expect(screen.getByLabelText('Bill date')).toHaveValue('18/10/2026');
  expect(screen.getByLabelText('Due date (optional)')).toHaveValue(
    '30/10/2026',
  );
  expect(screen.getByRole('combobox', { name: 'Item 1' })).toHaveValue(
    item.name,
  );
  expect(screen.getByLabelText('Packs 1')).toHaveValue('2');
  expect(screen.getByLabelText('Qty 1')).toHaveValue('3');
  expect(screen.getByLabelText('Rate 1')).toHaveValue('9.87');
  expect(screen.getByLabelText('Discount')).toHaveValue('1.25');
  expect(screen.getByLabelText('Discount type')).toBeDisabled();
  expect(
    screen.queryByRole('option', { name: '% percent' }),
  ).not.toBeInTheDocument();
  expect(screen.getByLabelText('Notes (optional)')).toHaveValue(existing.notes);
  expect(screen.getByLabelText('Reason for changes')).toBeRequired();
  expect(screen.queryByLabelText(/Received now/)).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Payment method')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Save & Print' })).toBeVisible();
  expect(
    screen.queryByRole('button', { name: 'New Sale settings' }),
  ).not.toBeInTheDocument();
  expect(api.partyInvoiceHistory).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('Bill date'), {
    target: { value: '19/10/2026' },
  });
  await user.type(screen.getByLabelText('Reason for changes'), 'Correct date');
  await act(async () => new Promise((resolve) => setTimeout(resolve, 600)));
  expectNoNewSaleWrites(api);
  expect(api.lastRate).not.toHaveBeenCalled();
});

it('prints the existing revision from a clean editor and can save and print a validated revision', async () => {
  const api = editApi();
  vi.mocked(api.amendInvoice).mockResolvedValue({ ...record, revision: 2 });
  const print = vi.spyOn(window, 'print').mockImplementation(() => {});
  try {
    const user = await enterEdit(api);
    fireEvent.keyDown(screen.getByLabelText('Reason for changes'), {
      key: 'p',
      ctrlKey: true,
    });
    await waitFor(() => expect(print).toHaveBeenCalledOnce());
    expect(api.amendInvoice).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByRole('button', { name: 'Print invoice' }), {
      key: 'p',
      ctrlKey: true,
    });
    expect(print).toHaveBeenCalledTimes(2);

    await user.click(screen.getByRole('button', { name: 'Edit Invoice' }));
    const reason = screen.getByLabelText('Reason for changes');
    await user.type(reason, 'Update requested for printing');
    fireEvent.keyDown(reason, { key: 'p', ctrlKey: true });
    expect(
      screen.getByRole('dialog', { name: 'Save before printing?' }),
    ).toBeVisible();
    expect(api.amendInvoice).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect(reason).toHaveValue('Update requested for printing');
    fireEvent.keyDown(reason, { key: 'S', ctrlKey: true, shiftKey: true });
    await waitFor(() => expect(print).toHaveBeenCalledTimes(3));
    expect(api.amendInvoice).toHaveBeenCalledOnce();
    expectNoNewSaleWrites(api);
  } finally {
    print.mockRestore();
  }
});

it('requires a reason and saves once with Ctrl+S and the expected revision', async () => {
  const api = editApi();
  let finish!: (invoice: Invoice) => void;
  vi.mocked(api.amendInvoice).mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const user = await enterEdit(api);
  // Focus Mode hides the sidebar; open it so the page links can be checked.
  await showNavigation(user);
  fireEvent.keyDown(window, { key: 'F8' });
  expect(await screen.findByRole('alert')).toHaveTextContent('Enter a reason');
  expect(api.amendInvoice).not.toHaveBeenCalled();
  await user.type(
    screen.getByLabelText('Reason for changes'),
    'Correct quantity',
  );
  fireEvent.change(screen.getByLabelText('Qty 1'), { target: { value: '30' } });
  fireEvent.keyDown(window, { key: 'F9' });
  expect(api.amendInvoice).not.toHaveBeenCalled();
  fireEvent.keyDown(screen.getByLabelText('Reason for changes'), {
    key: 's',
    ctrlKey: true,
  });
  fireEvent.keyDown(window, { key: 'F8' });
  await waitFor(() => expect(api.amendInvoice).toHaveBeenCalledOnce());
  expect(screen.getByRole('button', { name: 'Sale' })).toBeDisabled();
  expect(api.amendInvoice).toHaveBeenCalledWith({
    invoiceId: record.id,
    expectedRevision: record.revision,
    reason: 'Correct quantity',
    input: {
      idempotencyKey: expect.any(String),
      partyId: record.partyId,
      invoiceDate: record.invoiceDate,
      dueDate: null,
      notes: record.notes,
      lines: [{ itemId: item.id, packs: '', qty: '30', ratePaise: '420' }],
      discount: { kind: 'AMOUNT', value: '0' },
      receivedPaise: '0',
      paymentMethod: 'Cash',
    },
  });
  await act(async () => finish({ ...record, revision: 2 }));
  await screen.findByRole('button', { name: 'Edit Invoice' });
  expect(
    screen.queryByRole('heading', { name: 'Edit Invoice' }),
  ).not.toBeInTheDocument();
  expect(screen.getByText(/Issued · Version 2/)).toBeVisible();
  await waitFor(() => expect(api.bootstrap).toHaveBeenCalledTimes(2));
  expect(screen.getByRole('button', { name: 'Sale' })).toBeEnabled();
  expectNoNewSaleWrites(api);
});

it.each([
  'Invoice changed; refresh before retrying',
  'Invoices with receipts cannot be amended',
])(
  'keeps unsaved fields and errors after backend refusal: %s',
  async (message) => {
    const api = editApi();
    vi.mocked(api.amendInvoice).mockRejectedValue(new Error(message));
    const user = await enterEdit(api);
    await user.type(screen.getByLabelText('Reason for changes'), 'Correction');
    fireEvent.change(screen.getByLabelText('Qty 1'), {
      target: { value: '31' },
    });
    fireEvent.keyDown(window, { key: 'F8' });
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.getByLabelText('Qty 1')).toHaveValue('31');
    expect(screen.getByLabelText('Reason for changes')).toHaveValue(
      'Correction',
    );
    expect(screen.getByRole('heading', { name: 'Edit Invoice' })).toBeVisible();
    expect(api.bootstrap).toHaveBeenCalledOnce();
    expectNoNewSaleWrites(api);
  },
);

it.each(['Cancel / Back', 'Sale', 'New Sale'])(
  'guards dirty navigation via %s and discards edits without mutating a draft',
  async (destination) => {
    const api = editApi();
    const user = await enterEdit(api);
    fireEvent.change(screen.getByLabelText('Qty 1'), {
      target: { value: '99' },
    });
    const unload = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(true);
    // Page links live in the sidebar, which Focus Mode hides.
    if (destination !== 'Cancel / Back') await showNavigation(user);
    await user.click(
      screen.getByRole('button', {
        name: destination === 'New Sale' ? /^New Sale/ : destination,
      }),
    );
    const prompt = screen.getByRole('dialog', {
      name: 'Discard invoice changes?',
    });
    fireEvent.keyDown(window, { key: 'F8' });
    expect(api.amendInvoice).not.toHaveBeenCalled();
    await user.click(
      within(prompt).getByRole('button', { name: 'Continue editing' }),
    );
    expect(screen.getByLabelText('Qty 1')).toHaveValue('99');
    await user.click(
      screen.getByRole('button', {
        name: destination === 'New Sale' ? /^New Sale/ : destination,
      }),
    );
    await user.click(screen.getByRole('button', { name: 'Discard changes' }));
    await waitFor(() =>
      expect(
        screen.queryByRole('heading', { name: 'Edit Invoice' }),
      ).not.toBeInTheDocument(),
    );
    if (destination === 'Cancel / Back')
      expect(screen.getByTestId('invoice-print')).toHaveTextContent(
        record.invoiceNumber,
      );
    // Starting a New Sale may preview its number, but it must not touch the draft.
    expect(api.createInvoice).not.toHaveBeenCalled();
    expect(api.saveDraft).not.toHaveBeenCalled();
    expect(api.clearDraft).not.toHaveBeenCalled();
    expect(api.amendInvoice).not.toHaveBeenCalled();
  },
);

it.each(['paid', 'cancelled', 'imported'])(
  'does not enter edit for a %s invoice',
  async (kind) => {
    const invoice: Invoice = {
      ...record,
      ...(kind === 'paid'
        ? { receivedPaise: '1' }
        : kind === 'cancelled'
          ? { status: 'CANCELLED' as const }
          : {
              imported: {
                sourceId: 'synthetic',
                batchId: 'batch',
                sourceVersion: '1',
                sourceState: 'active',
                taxPaise: '0',
                settlementDiscountPaise: '0',
                paymentTerms: '',
                dispatchStatus: '',
                unresolvedItemLines: [],
              },
            }),
    };
    const api = editApi(invoice);
    const user = userEvent.setup();
    render(<App api={api} />);
    await openPage(user, 'Sale');
    await user.click(
      screen.getByRole('button', {
        name: `Open invoice ${record.invoiceNumber}`,
      }),
    );
    const edit = await screen.findByRole('button', { name: 'Edit Invoice' });
    expect(edit).toBeDisabled();
    await user.click(edit);
    expect(
      screen.queryByRole('heading', { name: 'Edit Invoice' }),
    ).not.toBeInTheDocument();
    expect(api.amendInvoice).not.toHaveBeenCalled();
  },
);

it('confirms native close and retains edit state after close failure without writing a draft', async () => {
  native.isTauri.mockReturnValue(true);
  let requestClose!: (event: { preventDefault: () => void }) => void;
  native.onCloseRequested.mockImplementation((listener) => {
    requestClose = listener;
    return Promise.resolve(vi.fn());
  });
  native.close.mockRejectedValueOnce(new Error('Synthetic close failure'));
  const api = editApi();
  const user = await enterEdit(api);
  fireEvent.change(screen.getByLabelText('Qty 1'), { target: { value: '32' } });
  const prevented = vi.fn();
  act(() => requestClose({ preventDefault: prevented }));
  expect(prevented).toHaveBeenCalledOnce();
  expect(
    screen.getByRole('dialog', { name: 'Discard invoice changes and close?' }),
  ).toBeVisible();
  expect(
    screen.queryByRole('button', { name: 'Keep draft & close' }),
  ).not.toBeInTheDocument();
  await user.click(
    screen.getByRole('button', { name: 'Discard changes & close' }),
  );
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Synthetic close failure',
  );
  expect(screen.getByLabelText('Qty 1')).toHaveValue('32');
  await user.click(screen.getByRole('button', { name: 'Continue editing' }));
  const unload = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(unload);
  expect(unload.defaultPrevented).toBe(true);
  act(() => requestClose({ preventDefault: vi.fn() }));
  await user.click(
    screen.getByRole('button', { name: 'Discard changes & close' }),
  );
  expect(native.close).toHaveBeenCalledTimes(2);
  expectNoNewSaleWrites(api);
});

it('keeps an Item created during amendment in the App catalog after cancelling the amendment', async () => {
  const user = userEvent.setup();
  const created = {
    ...item,
    id: 'new-master',
    name: 'New Edit Master',
    saleRatePaise: '2345',
  };
  const api = makeApi({
    bootstrap: vi.fn().mockResolvedValue({
      business,
      parties: [party],
      items: [item],
      invoices: [record],
      draft: null,
    }),
    createItem: vi.fn().mockResolvedValue(created),
  });
  render(<App api={api} />);
  await screen.findByRole('heading', { name: 'New Sale' });
  await openPage(user, 'Sale');
  await user.click(
    screen.getByRole('button', {
      name: `Open invoice ${record.invoiceNumber}`,
    }),
  );
  await user.click(await screen.findByRole('button', { name: 'Edit Invoice' }));
  const picker = screen.getByRole('combobox', { name: 'Item 1' });
  await user.click(picker);
  await user.type(picker, created.name);
  await user.keyboard('{Alt>}n{/Alt}');
  const add = screen.getByRole('dialog', { name: 'Add Item' });
  await user.clear(within(add).getByLabelText('Sale rate (₹)'));
  await user.type(within(add).getByLabelText('Sale rate (₹)'), '23.45');
  await user.click(within(add).getByRole('button', { name: 'Create Item' }));
  await waitFor(() => expect(screen.getByLabelText('Packs 1')).toHaveFocus());
  expect(screen.getByLabelText('Rate 1')).toHaveValue('23.45');
  await user.click(screen.getByRole('button', { name: 'Cancel / Back' }));
  await user.click(screen.getByRole('button', { name: 'Discard changes' }));
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
  );
  await openPage(user, 'Items');
  expect(screen.getByRole('cell', { name: created.name })).toBeVisible();
  expect(api.createItem).toHaveBeenCalledOnce();
  expect(api.bootstrap).toHaveBeenCalledOnce();
  expect(api.amendInvoice).not.toHaveBeenCalled();
  expect(api.createInvoice).not.toHaveBeenCalled();
  expect(api.updateItem).not.toHaveBeenCalled();
});
