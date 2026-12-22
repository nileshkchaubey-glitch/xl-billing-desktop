import {
  render as renderPage,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../../components/SaveMessages';
import type {
  BillingApi,
  OpeningPayable,
  SupplierStatement,
} from '../../../../../packages/contracts';
import { party } from '../invoice-entry/InvoiceEditor.fixtures';
import { PartyRegister } from '../masters/PartyRegister';
import { SupplierPanel } from './SupplierPanel';
import { bothParty, paymentOutApi, supplier } from './paymentOut.fixtures';

const statement: SupplierStatement = {
  supplierId: bothParty.id,
  supplierName: bothParty.name,
  openingBalancePaise: '0',
  addedPaise: '250000',
  paidPaise: '100000',
  closingBalancePaise: '150000',
  rows: [
    {
      id: 'op1',
      date: '2026-11-01',
      kind: 'OPENING_PAYABLE',
      reference: 'Opening To pay',
      addedPaise: '50000',
      paidPaise: '0',
      balancePaise: '50000',
    },
    {
      id: 'pb1',
      date: '2026-11-05',
      kind: 'PURCHASE',
      reference: 'PUR/2026-27/000001',
      addedPaise: '200000',
      paidPaise: '0',
      balancePaise: '250000',
    },
    {
      id: 'pay1',
      date: '2026-11-10',
      kind: 'PAYMENT_OUT',
      reference: 'UPI UPI-77',
      addedPaise: '0',
      paidPaise: '100000',
      balancePaise: '150000',
    },
    {
      id: 'pay2',
      date: '2026-11-12',
      kind: 'PAYMENT_OUT_REVERSED',
      reference: 'reversal',
      addedPaise: '30000',
      paidPaise: '0',
      balancePaise: '180000',
    },
  ],
};

const opening: OpeningPayable = {
  id: 'op1',
  supplierId: bothParty.id,
  supplierName: bothParty.name,
  openingDate: '2026-11-01',
  amountPaise: '50000',
  paidPaise: '10000',
  duePaise: '40000',
  revision: 2,
  notes: '',
  updatedAt: '2026-11-01T10:00:00Z',
};

/** The opening To pay shows its save messages through the app's ToastProvider. */
const render = (page: ReactNode) =>
  renderPage(page, { wrapper: ToastProvider });

function panelApi(overrides: Partial<BillingApi> = {}) {
  return paymentOutApi({
    supplierStatement: vi.fn().mockResolvedValue(statement),
    listOpeningPayables: vi.fn().mockResolvedValue([]),
    createOpeningPayable: vi.fn().mockResolvedValue(opening),
    correctOpeningPayable: vi.fn().mockResolvedValue(opening),
    ...overrides,
  });
}

describe('Parties: To pay and supplier side (#101)', () => {
  it("shows To pay next to Due and keeps a Both party's To receive and To pay separate", async () => {
    const user = userEvent.setup();
    const both = { ...bothParty, outstandingPaise: '1500000' };
    render(
      <PartyRegister
        parties={[party, supplier, both]}
        search=""
        onSearch={vi.fn()}
        onAddParty={vi.fn()}
        onEditCity={vi.fn()}
        toPay={{ [supplier.id]: '230000', [both.id]: '400000' }}
        renderSupplier={(selected) => <p>Supplier side of {selected.name}</p>}
        renderHistory={(id) => <p>Customer history {id}</p>}
      />,
    );
    const list = screen.getByRole('table');
    expect(
      within(list).getByRole('columnheader', { name: 'To pay' }),
    ).toBeVisible();
    const row = (name: string) =>
      screen
        .getByRole('button', { name: `Select Party ${name}` })
        .closest('tr')!;
    expect(row(party.name)).toHaveTextContent('—');
    expect(row(supplier.name)).toHaveTextContent('₹2,300.00');
    expect(row(both.name)).toHaveTextContent('₹15,000.00');
    expect(row(both.name)).toHaveTextContent('₹4,000.00');

    // Customer only: no supplier side.
    let detail = screen.getByRole('region', { name: 'Selected Party' });
    expect(within(detail).queryByText(/Supplier side/)).toBeNull();
    expect(
      within(detail).getByText(`Customer history ${party.id}`),
    ).toBeVisible();

    await user.click(
      screen.getByRole('button', { name: `Select Party ${both.name}` }),
    );
    detail = screen.getByRole('region', { name: 'Selected Party' });
    // Never netted: ₹15,000 to receive and ₹4,000 to pay, shown apart.
    expect(
      within(detail).getByText('To receive').nextSibling,
    ).toHaveTextContent('₹15,000.00');
    expect(within(detail).getByText('To pay').nextSibling).toHaveTextContent(
      '₹4,000.00',
    );
    expect(within(detail).queryByText('₹11,000.00')).toBeNull();
    expect(
      within(detail).getByText(`Supplier side of ${both.name}`),
    ).toBeVisible();
    expect(
      within(detail).getByText(`Customer history ${both.id}`),
    ).toBeVisible();

    // Supplier only: supplier side, no customer history.
    await user.click(
      screen.getByRole('button', { name: `Select Party ${supplier.name}` }),
    );
    detail = screen.getByRole('region', { name: 'Selected Party' });
    expect(
      within(detail).getByText(`Supplier side of ${supplier.name}`),
    ).toBeVisible();
    expect(within(detail).queryByText(/Customer history/)).toBeNull();
  });

  it('shows the supplier statement with the running To pay and prints it', async () => {
    const user = userEvent.setup();
    const api = panelApi();
    render(
      <SupplierPanel
        api={api}
        party={bothParty}
        onPay={vi.fn()}
        onChanged={vi.fn()}
      />,
    );
    const table = await screen.findByRole('region', {
      name: 'Supplier statement',
    });
    const rows = within(table).getAllByRole('row');
    expect(rows[1]).toHaveTextContent('Opening To pay');
    expect(rows[2]).toHaveTextContent('Purchase');
    expect(rows[2]).toHaveTextContent('₹2,500.00');
    expect(rows[3]).toHaveTextContent('Payment-Out');
    expect(rows[3]).toHaveTextContent('₹1,000.00');
    expect(rows[3]).toHaveTextContent('₹1,500.00');
    expect(rows[4]).toHaveTextContent('Payment-Out reversed');
    expect(rows.at(-1)).toHaveTextContent('Closing To pay');
    expect(api.supplierStatement).toHaveBeenCalledWith({
      supplierId: bothParty.id,
    });

    await user.click(
      screen.getByRole('button', { name: 'Print supplier statement' }),
    );
    const preview = await screen.findByRole('dialog', {
      name: 'Supplier statement preview',
    });
    const sheet = within(preview).getByRole('article', {
      name: 'Complete Supplier statement',
    });
    expect(within(sheet).getByText('Supplier:')).toBeVisible();
    expect(
      within(sheet).getByRole('columnheader', { name: 'To pay' }),
    ).toBeVisible();
    expect(within(sheet).getByText('Closing To pay')).toBeVisible();
    expect(within(sheet).getByText('Payment-Out reversed')).toBeVisible();
  });

  it('sets the opening To pay once and reuses the request key on a retry', async () => {
    const user = userEvent.setup();
    const changed = vi.fn().mockResolvedValue(undefined);
    const api = panelApi({
      createOpeningPayable: vi
        .fn()
        .mockRejectedValueOnce(new Error('Database is busy'))
        .mockResolvedValue(opening),
      listOpeningPayables: vi
        .fn()
        .mockResolvedValueOnce([])
        .mockResolvedValue([{ ...opening, supplierId: supplier.id }]),
    });
    render(
      <SupplierPanel
        api={api}
        party={supplier}
        onPay={vi.fn()}
        onChanged={changed}
      />,
    );
    const form = await screen.findByRole('form', {
      name: 'Set opening To pay',
    });
    await user.type(
      within(form).getByRole('textbox', { name: 'Opening To pay (₹)' }),
      '500',
    );
    await user.keyboard('{F8}');
    expect(
      await screen.findByText('Not saved. Database is busy'),
    ).toBeVisible();
    // The keys still work: the focus is back in the field.
    expect(
      within(form).getByRole('textbox', { name: 'Opening To pay (₹)' }),
    ).toHaveFocus();
    expect(
      within(form).getByRole('textbox', { name: 'Opening To pay (₹)' }),
    ).toHaveValue('500');
    await user.click(
      within(form).getByRole('button', { name: 'Set opening To pay' }),
    );
    await waitFor(() => expect(changed).toHaveBeenCalled());
    const calls = vi.mocked(api.createOpeningPayable).mock.calls;
    expect(calls[0][0]).toMatchObject({
      supplierId: supplier.id,
      amountPaise: '50000',
    });
    expect(calls[1][0].idempotencyKey).toBe(calls[0][0].idempotencyKey);
    expect(
      await screen.findByText(
        `Opening To pay saved · ₹500.00 · ${supplier.name}`,
      ),
    ).toBeVisible();
    // The form goes away at once, so it cannot be saved a second time.
    expect(
      screen.queryByRole('form', { name: 'Set opening To pay' }),
    ).toBeNull();
  });

  it('corrects the opening To pay with a reason and its revision', async () => {
    const user = userEvent.setup();
    const api = panelApi({
      listOpeningPayables: vi.fn().mockResolvedValue([opening]),
    });
    render(
      <SupplierPanel
        api={api}
        party={bothParty}
        onPay={vi.fn()}
        onChanged={vi.fn()}
      />,
    );
    expect(
      await screen.findByText(
        /₹500.00 on 01\/11\/2026 · Paid ₹100.00 · Due ₹400.00/,
      ),
    ).toBeVisible();
    expect(
      screen.queryByRole('form', { name: 'Set opening To pay' }),
    ).toBeNull();
    await user.click(
      screen.getByRole('button', { name: 'Correct opening To pay' }),
    );
    const form = screen.getByRole('form', { name: 'Correct opening To pay' });
    expect(
      within(form).getByRole('textbox', { name: 'Correct amount (₹)' }),
    ).toHaveFocus();
    await user.type(
      within(form).getByRole('textbox', { name: 'Correct amount (₹)' }),
      '450',
    );
    await user.type(
      within(form).getByRole('textbox', { name: 'Reason for correction' }),
      'Supplier ledger check',
    );
    await user.click(
      within(form).getByRole('button', { name: 'Save correction' }),
    );
    await waitFor(() => expect(api.correctOpeningPayable).toHaveBeenCalled());
    expect(vi.mocked(api.correctOpeningPayable).mock.calls[0][0]).toMatchObject(
      {
        id: opening.id,
        expectedRevision: 2,
        amountPaise: '45000',
        reason: 'Supplier ledger check',
      },
    );
  });

  it('checks the fields, saves with F8 and Ctrl+S, and never with Enter (#87)', async () => {
    const user = userEvent.setup();
    const api = panelApi();
    render(
      <SupplierPanel
        api={api}
        party={supplier}
        onPay={vi.fn()}
        onChanged={vi.fn()}
      />,
    );
    const amount = await screen.findByRole('textbox', {
      name: 'Opening To pay (₹)',
    });
    const date = screen.getByRole('textbox', { name: 'Opening date' });
    await user.click(amount);
    await user.keyboard('{F8}');
    expect(
      screen.getByText('Enter a number like 500 or 500.50.'),
    ).toBeVisible();
    expect(amount).toHaveFocus();
    await user.keyboard('0');
    await user.clear(date);
    await user.type(date, '31/12/2999');
    await user.keyboard('{Control>}s{/Control}');
    expect(screen.getByText('Date cannot be after today.')).toBeVisible();
    expect(screen.getByText('Amount must be more than 0.')).toBeVisible();
    expect(date).toHaveFocus();
    await user.clear(date);
    await user.type(date, '05/04/2026{Enter}');
    expect(amount).toHaveFocus();
    await user.keyboard('750.50{Enter}');
    expect(screen.getByRole('textbox', { name: 'Notes' })).toHaveFocus();
    expect(api.createOpeningPayable).not.toHaveBeenCalled();
    await user.keyboard('{Control>}s{/Control}');
    await waitFor(() =>
      expect(api.createOpeningPayable).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          openingDate: '2026-04-05',
          amountPaise: '75050',
        }),
      ),
    );
  });

  it('asks before typed work is lost: Esc, another Party, and search (#87)', async () => {
    const user = userEvent.setup();
    const api = panelApi();
    function Parties() {
      const [unsaved, setUnsaved] = useState(false);
      const [search, setSearch] = useState('');
      return (
        <PartyRegister
          parties={[bothParty, party, supplier]}
          search={search}
          onSearch={setSearch}
          onAddParty={vi.fn()}
          onEditCity={vi.fn()}
          unsaved={unsaved}
          renderSupplier={(selected) => (
            <SupplierPanel
              key={selected.id}
              api={api}
              party={selected}
              onPay={vi.fn()}
              onChanged={vi.fn()}
              onDirty={setUnsaved}
            />
          )}
        />
      );
    }
    render(<Parties />);
    const row = (name: string) =>
      screen.getByRole('button', { name: `Select Party ${name}` });
    const opened = () =>
      within(
        screen.getByRole('region', { name: 'Selected Party' }),
      ).getAllByRole('heading')[0].textContent;
    const amount = () =>
      screen.findByRole('textbox', { name: 'Opening To pay (₹)' });
    // Opened by the search only, not by a click: typing must not change it.
    const search = screen.getByRole('textbox', { name: 'Search Parties' });
    await user.click(row(bothParty.name));
    await user.type(search, supplier.name);
    expect(opened()).toBe(supplier.name);
    await user.type(await amount(), '500');
    expect(await amount()).toHaveValue('500');
    expect(opened()).toBe(supplier.name);

    // Search can hide the row, but not the Party with typed work.
    await user.clear(search);
    await user.type(search, party.name);
    expect(await amount()).toHaveValue('500');
    // It stays open when nothing is typed any more, until the search changes.
    await user.clear(await amount());
    expect(opened()).toBe(supplier.name);
    await user.type(await amount(), '500');
    await user.clear(search);
    expect(await amount()).toHaveValue('500');

    await user.click(row(party.name));
    expect(screen.getByRole('button', { name: 'Keep editing' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(await amount()).toHaveValue('500');
    await user.click(row(party.name));
    await user.click(screen.getByRole('button', { name: 'Discard' }));
    expect(screen.getByRole('heading', { name: party.name })).toBeVisible();

    // Nothing is typed now, so nothing is asked.
    await user.click(row(supplier.name));
    await user.type(await amount(), '7{Escape}');
    await user.click(screen.getByRole('button', { name: 'Discard' }));
    expect(await amount()).toHaveValue('');
    await user.click(row(party.name));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('heading', { name: party.name })).toBeVisible();
    expect(api.createOpeningPayable).not.toHaveBeenCalled();
  });
});
