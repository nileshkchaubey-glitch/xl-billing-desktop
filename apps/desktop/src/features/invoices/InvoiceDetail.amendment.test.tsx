import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import type {
  Invoice,
  ItemRateHistory,
} from '../../../../../packages/contracts';
import { item, makeApi, record } from '../invoice-entry/InvoiceEditor.fixtures';
import { ToastProvider } from '../../components/SaveMessages';
import { InvoiceDetailEditorFixture as InvoiceDetail } from './InvoiceEdit.fixtures';

const second = {
  ...item,
  id: 'second',
  name: 'Blue Soap 100 g',
  saleRatePaise: '9900',
};
const savedRate: ItemRateHistory = {
  invoiceId: 'saved-history',
  invoiceNumber: 'SAVED-HISTORY',
  invoiceDate: '2026-09-01',
  imported: true,
  position: 0,
  quantity: '2',
  unit: 'pcs',
  ratePaise: '12345',
};
const twoLines = {
  ...record,
  lines: [record.lines[0], { ...record.lines[0], qty: '7', ratePaise: '800' }],
};

async function openEdit(
  api = makeApi(),
  invoice: Invoice = record,
  onItem = vi.fn(),
) {
  const user = userEvent.setup();
  const changed = vi.fn();
  render(
    <InvoiceDetail
      api={api}
      invoice={invoice}
      items={[item, second]}
      onItem={onItem}
      onChanged={changed}
      autoPrint={false}
      onNew={vi.fn()}
      onSales={vi.fn()}
      onPrintDone={vi.fn()}
    />,
    { wrapper: ToastProvider },
  );
  await user.click(screen.getByRole('button', { name: 'Edit Invoice' }));
  return {
    user,
    changed,
    dialog: screen.getByRole('region', { name: 'Edit Invoice' }),
  };
}
const rateInput = (row = 1) =>
  screen.getByRole('textbox', { name: `Rate ${row}` });
const itemInput = (row = 1) =>
  screen.getByRole('combobox', { name: `Item ${row}` });
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (cause: Error) => void;
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}

it('searches existing Items with New Sale token matching and preserves saved rate until explicit Use', async () => {
  const api = makeApi({
    itemRateHistory: vi.fn().mockResolvedValue([savedRate]),
  });
  const { user } = await openEdit(api);
  expect(rateInput()).toHaveValue('4.20');
  expect(api.itemRateHistory).not.toHaveBeenCalled();
  expect(
    screen.getByRole('textbox', { name: 'Reason for changes' }),
  ).toHaveAttribute('rows', '1');
  expect(
    screen.queryByRole('heading', { name: 'Recent Party invoices' }),
  ).not.toBeInTheDocument();
  expect(api.partyInvoiceHistory).not.toHaveBeenCalled();
  await user.click(itemInput());
  await user.type(itemInput(), 'soap blue 100 g');
  expect(
    within(
      screen.getByRole('listbox', { name: 'Item 1 choices' }),
    ).getAllByRole('option'),
  ).toHaveLength(1);
  await user.keyboard('{Enter}');
  expect(itemInput()).toHaveValue(second.name);
  expect(screen.getByLabelText('Packs 1')).toHaveFocus();
  expect(rateInput()).toHaveValue('4.20');
  await user.click(rateInput());
  const popup = await screen.findByRole('dialog', {
    name: 'Recent prices · row 1',
  });
  expect(popup).toBeVisible();
  expect(api.itemRateHistory).toHaveBeenCalledWith(record.partyId, second.id);
  expect(rateInput()).toHaveValue('4.20');
  await user.keyboard('{Alt>}{ArrowDown}{/Alt}');
  expect(popup).toHaveFocus();
  await user.tab();
  expect(screen.getByRole('button', { name: /^Use / })).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(rateInput()).toHaveValue('123.45');
  expect(rateInput()).toHaveFocus();
  expect(
    screen.queryByRole('dialog', { name: /Recent prices/ }),
  ).not.toBeInTheDocument();
  expect(api.lastRate).not.toHaveBeenCalled();
  expect(api.amendInvoice).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Cancel / Back' }));
  expect(api.amendInvoice).not.toHaveBeenCalled();
  expect(screen.getByTestId('invoice-print')).toHaveTextContent('₹105.00');
});

it('Quick Add creates a Unicode master on the originating stable line, retains unsaved input and returns to the row entry fields', async () => {
  const created = {
    ...item,
    id: 'unicode-created',
    name: 'केसर સાબુ 100 g',
    saleRatePaise: '7890',
  };
  const create = deferred<typeof created>();
  const onItem = vi.fn();
  const api = makeApi({ createItem: vi.fn().mockReturnValue(create.promise) });
  const { user } = await openEdit(api, twoLines, onItem);
  fireEvent.change(screen.getByLabelText('Qty 1'), {
    target: { value: '31' },
  });
  fireEvent.change(screen.getByLabelText('Bill date'), {
    target: { value: '20/10/2026' },
  });
  await user.type(screen.getByLabelText('Notes (optional)'), 'Unsaved notes');
  await user.click(itemInput(2));
  await user.type(itemInput(2), created.name);
  await user.click(screen.getByRole('button', { name: '+ Add new Item' }));
  const add = screen.getByRole('dialog', { name: 'Add Item' });
  expect(within(add).getByLabelText('Item name')).toHaveValue(created.name);
  expect(within(add).getByLabelText('Item name')).toHaveFocus();
  await user.clear(within(add).getByLabelText('Sale rate (₹)'));
  await user.type(within(add).getByLabelText('Sale rate (₹)'), '78.90');
  await user.click(within(add).getByRole('button', { name: 'Create Item' }));
  expect(api.amendInvoice).not.toHaveBeenCalled();
  await act(async () => create.resolve(created));
  await waitFor(() =>
    expect(
      screen.queryByRole('dialog', { name: 'Add Item' }),
    ).not.toBeInTheDocument(),
  );
  expect(screen.getByLabelText('Packs 2')).toHaveFocus();
  // The Item callback updates the catalog without a bootstrap or invoice save.
  await user.tab();
  expect(itemInput(2)).toHaveValue(created.name);
  expect(rateInput(2)).toHaveValue('78.90');
  expect(rateInput()).toHaveValue('4.20');
  expect(screen.getByLabelText('Qty 1')).toHaveValue('31');
  expect(screen.getByLabelText('Qty 2')).toHaveValue('7');
  expect(screen.getByLabelText('Bill date')).toHaveValue('20/10/2026');
  expect(screen.getByLabelText('Notes (optional)')).toHaveValue(
    'Unsaved notes',
  );
  expect(onItem).toHaveBeenCalledExactlyOnceWith(created);
  expect(api.createItem).toHaveBeenCalledWith(
    expect.objectContaining({ name: created.name, saleRatePaise: '7890' }),
  );
  expect(api.bootstrap).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Cancel / Back' }));
  expect(api.amendInvoice).not.toHaveBeenCalled();
  expect(api.invoiceHistory).not.toHaveBeenCalled();
  expect(screen.getByTestId('invoice-print')).toHaveTextContent('₹105.00');
});

it('Alt+N prefills Add Item after row removal; creation failure and retry retain the edit and dialog name', async () => {
  const created = { ...second, id: 'quick-created', name: 'Quick Added' };
  const api = makeApi({
    createItem: vi
      .fn()
      .mockRejectedValueOnce(new Error('Item save unavailable'))
      .mockResolvedValueOnce(created),
  });
  const { user } = await openEdit(api, twoLines);
  await user.click(screen.getByRole('button', { name: 'Remove row 1' }));
  expect(rateInput()).toHaveValue('8.00');
  await user.click(itemInput());
  await user.type(itemInput(), created.name);
  await user.keyboard('{Alt>}n{/Alt}');
  const add = screen.getByRole('dialog', { name: 'Add Item' });
  expect(within(add).getByLabelText('Item name')).toHaveValue(created.name);
  await user.clear(within(add).getByLabelText('Sale rate (₹)'));
  await user.type(within(add).getByLabelText('Sale rate (₹)'), '99.00');
  await user.click(within(add).getByRole('button', { name: 'Create Item' }));
  expect(await within(add).findByRole('alert')).toHaveTextContent(
    'Item save unavailable',
  );
  expect(within(add).getByLabelText('Item name')).toHaveValue(created.name);
  await user.click(within(add).getByRole('button', { name: 'Create Item' }));
  await waitFor(() => expect(screen.getByLabelText('Packs 1')).toHaveFocus());
  await user.tab();
  expect(itemInput()).toHaveValue(created.name);
  expect(rateInput()).toHaveValue('99.00');
  expect(screen.getByLabelText('Qty 1')).toHaveValue('7');
  expect(screen.queryByLabelText('Qty 2')).not.toBeInTheDocument();
  expect(api.amendInvoice).not.toHaveBeenCalled();
});

it('cancels Quick Add into the same Item without creating or saving an invoice', async () => {
  const api = makeApi();
  const { user } = await openEdit(api);
  await user.click(itemInput());
  await user.type(itemInput(), 'Unsaved Item');
  await user.keyboard('{Alt>}n{/Alt}');
  await user.click(
    within(screen.getByRole('dialog', { name: 'Add Item' })).getByRole(
      'button',
      { name: 'Cancel' },
    ),
  );
  await waitFor(() => expect(itemInput()).toHaveFocus());
  expect(itemInput()).toHaveValue('Unsaved Item');
  expect(rateInput()).toHaveValue('4.20');
  expect(api.createItem).not.toHaveBeenCalled();
  expect(api.amendInvoice).not.toHaveBeenCalled();
});

it('shows only five prices; Escape from choices preserves the edit and original rate, and manual entry wins', async () => {
  const pending = deferred<ItemRateHistory[]>();
  const api = makeApi({
    itemRateHistory: vi.fn().mockReturnValue(pending.promise),
  });
  const { user } = await openEdit(api, twoLines);
  await user.click(rateInput(2));
  expect(screen.getByText('Loading recent prices…')).toHaveAttribute(
    'role',
    'status',
  );
  await user.clear(rateInput(2));
  await user.type(rateInput(2), '27.50');
  await act(async () =>
    pending.resolve(
      Array.from({ length: 6 }, (_, position) => ({ ...savedRate, position })),
    ),
  );
  expect(screen.getAllByRole('button', { name: /^Use / })).toHaveLength(5);
  expect(rateInput(2)).toHaveValue('27.50');
  expect(rateInput()).toHaveValue('4.20');
  await user.keyboard('{Alt>}{ArrowDown}{/Alt}{Tab}{Escape}');
  expect(rateInput(2)).toHaveFocus();
  expect(
    screen.getByRole('region', { name: 'Edit Invoice' }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole('dialog', { name: /Recent prices/ }),
  ).not.toBeInTheDocument();
  await user.tab({ shift: true });
  expect(screen.getByLabelText('Qty 2')).toHaveFocus();
  expect(api.amendInvoice).not.toHaveBeenCalled();
});

it.each(['resolve', 'reject'] as const)(
  'ignores late history %s after selecting a different Item',
  async (outcome) => {
    const old = deferred<ItemRateHistory[]>();
    const api = makeApi({
      itemRateHistory: vi
        .fn()
        .mockReturnValueOnce(old.promise)
        .mockResolvedValueOnce([
          { ...savedRate, invoiceNumber: 'CURRENT-ITEM' },
        ]),
    });
    const { user } = await openEdit(api);
    await user.click(rateInput());
    expect(api.itemRateHistory).toHaveBeenCalledExactlyOnceWith(
      record.partyId,
      item.id,
    );
    await user.click(itemInput());
    await user.type(itemInput(), 'Blue');
    await user.keyboard('{Enter}');
    expect(itemInput()).toHaveValue(second.name);
    expect(screen.getByLabelText('Packs 1')).toHaveFocus();
    await user.click(rateInput());
    expect(rateInput()).toHaveFocus();
    expect(api.itemRateHistory).toHaveBeenCalledTimes(2);
    expect(api.itemRateHistory).toHaveBeenNthCalledWith(
      2,
      record.partyId,
      second.id,
    );
    await screen.findByText('CURRENT-ITEM · Imported');
    await act(async () => {
      if (outcome === 'resolve') old.resolve([savedRate]);
      else old.reject(new Error('Late failure'));
    });
    expect(
      screen.queryByText('SAVED-HISTORY · Imported'),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByText('CURRENT-ITEM · Imported')).toBeVisible();
    expect(rateInput()).toHaveValue('4.20');
  },
);

it('ignores late history after removing a line and reusing its row number', async () => {
  const old = deferred<ItemRateHistory[]>();
  const api = makeApi({
    itemRateHistory: vi
      .fn()
      .mockReturnValueOnce(old.promise)
      .mockResolvedValueOnce([
        { ...savedRate, invoiceNumber: 'SURVIVING-LINE' },
      ]),
  });
  const { user } = await openEdit(api, twoLines);
  await user.click(rateInput());
  expect(api.itemRateHistory).toHaveBeenCalledExactlyOnceWith(
    record.partyId,
    item.id,
  );
  await user.click(screen.getByRole('button', { name: 'Remove row 1' }));
  await user.click(screen.getByLabelText('Qty 1'));
  expect(screen.getByLabelText('Qty 1')).toHaveValue('7');
  await user.tab();
  expect(rateInput()).toHaveFocus();
  expect(api.itemRateHistory).toHaveBeenCalledTimes(2);
  expect(api.itemRateHistory).toHaveBeenNthCalledWith(
    2,
    record.partyId,
    item.id,
  );
  await screen.findByText('SURVIVING-LINE · Imported');
  await act(async () => old.resolve([savedRate]));
  expect(
    screen.queryByText('SAVED-HISTORY · Imported'),
  ).not.toBeInTheDocument();
  expect(screen.getByText('SURVIVING-LINE · Imported')).toBeVisible();
  expect(rateInput()).toHaveValue('8.00');
});

it('retries history errors while keeping unsaved input and reports empty history without changing rate', async () => {
  const api = makeApi({
    itemRateHistory: vi
      .fn()
      .mockRejectedValueOnce(new Error('Offline read failed'))
      .mockResolvedValueOnce([]),
  });
  const { user } = await openEdit(api);
  fireEvent.change(screen.getByLabelText('Qty 1'), {
    target: { value: '31' },
  });
  await user.click(rateInput());
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Rate history unavailable',
  );
  await user.click(screen.getByRole('button', { name: 'Retry prices' }));
  expect(
    await screen.findByText('No saved prices for this Party and Item.'),
  ).toHaveAttribute('role', 'status');
  expect(api.itemRateHistory).toHaveBeenCalledTimes(2);
  expect(rateInput()).toHaveValue('4.20');
  expect(screen.getByLabelText('Qty 1')).toHaveValue('31');
  expect(api.amendInvoice).not.toHaveBeenCalled();
});

it('preserves qty/date/due/discount/notes/reason on amendment failure and retries the identical request', async () => {
  const retry = deferred<Invoice>();
  const api = makeApi({
    amendInvoice: vi
      .fn()
      .mockRejectedValueOnce(new Error('Save failed'))
      .mockReturnValueOnce(retry.promise),
  });
  const { user, changed } = await openEdit(api);
  for (const [label, value] of [
    ['Bill date', '20/10/2026'],
    ['Due date (optional)', '30/10/2026'],
    ['Packs 1', '2'],
    ['Qty 1', '3'],
    ['Rate 1', '10.50'],
    ['Discount', '1.25'],
    ['Notes (optional)', 'Unsaved note'],
    ['Reason for changes', 'Correct entered quantity'],
  ]) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  }
  await user.click(screen.getByRole('button', { name: /^Save Changes/ }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Save failed');
  expect(screen.getByLabelText('Reason for changes')).toHaveValue(
    'Correct entered quantity',
  );
  expect(rateInput()).toHaveValue('10.50');
  await user.click(screen.getByRole('button', { name: /^Save Changes/ }));
  expect(screen.getByRole('button', { name: /^Saving/ })).toBeDisabled();
  expect(api.amendInvoice).toHaveBeenCalledTimes(2);
  const calls = vi.mocked(api.amendInvoice).mock.calls;
  expect(calls[1]).toEqual(calls[0]);
  expect(calls[1][0]).toMatchObject({
    invoiceId: record.id,
    expectedRevision: 1,
    reason: 'Correct entered quantity',
    input: {
      partyId: record.partyId,
      invoiceDate: '2026-10-20',
      dueDate: '2026-10-30',
      notes: 'Unsaved note',
      lines: [{ itemId: item.id, packs: '2', qty: '3', ratePaise: '1050' }],
      discount: { kind: 'AMOUNT', value: '125' },
      receivedPaise: '0',
    },
  });
  await act(async () => retry.resolve({ ...record, revision: 2 }));
  expect(changed).toHaveBeenCalledOnce();
});

it('requires an audit reason and a selected Item before amendment submission', async () => {
  const api = makeApi();
  const { user } = await openEdit(api);
  await user.click(screen.getByRole('button', { name: /^Save Changes/ }));
  expect(api.amendInvoice).not.toHaveBeenCalled();
  await user.type(screen.getByLabelText('Reason for changes'), 'Correction');
  await user.click(itemInput());
  await user.type(itemInput(), 'Unselected search');
  await user.click(screen.getByRole('button', { name: /^Save Changes/ }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Choose an Item for every line',
  );
  expect(api.amendInvoice).not.toHaveBeenCalled();
});

it.each(['blur', 'Escape', 'cancel'] as const)(
  'does not reopen or save for a late history response after %s',
  async (dismiss) => {
    const pending = deferred<ItemRateHistory[]>();
    const api = makeApi({
      itemRateHistory: vi.fn().mockReturnValue(pending.promise),
    });
    const { user } = await openEdit(api);
    await user.click(rateInput());
    if (dismiss === 'blur') await user.click(screen.getByLabelText('Qty 1'));
    else if (dismiss === 'Escape') await user.keyboard('{Escape}');
    else
      await user.click(screen.getByRole('button', { name: 'Cancel / Back' }));
    await act(async () => pending.resolve([savedRate]));
    expect(
      screen.queryByRole('dialog', { name: /Recent prices/ }),
    ).not.toBeInTheDocument();
    expect(api.amendInvoice).not.toHaveBeenCalled();
    if (dismiss === 'cancel')
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    else {
      expect(
        screen.getByRole('region', { name: 'Edit Invoice' }),
      ).toBeInTheDocument();
      expect(rateInput()).toHaveValue('4.20');
    }
  },
);
