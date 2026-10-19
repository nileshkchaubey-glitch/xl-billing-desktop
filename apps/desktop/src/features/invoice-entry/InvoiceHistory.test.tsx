import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type {
  ItemRateHistory,
  PartyInvoiceHistory,
} from '../../../../../packages/contracts';
import { draft, makeApi, record, renderEditor } from './InvoiceEditor.fixtures';
import { PartyHistory } from './PartyHistory';

const rate: ItemRateHistory = {
  invoiceId: 'old1',
  invoiceNumber: 'OLD-1',
  invoiceDate: '2026-09-01',
  imported: true,
  position: 0,
  quantity: '25',
  unit: 'pcs',
  ratePaise: '12345',
};
const history: PartyInvoiceHistory = {
  invoices: [
    {
      ...record,
      id: 'old1',
      invoiceNumber: 'OLD-1',
      imported: true,
      totalPaise: '10000',
      receivedPaise: '4000',
      balancePaise: '6000',
    },
  ],
  latestEligibleInvoiceId: 'old1',
};

describe('Party invoice and rate history assistance', () => {
  it('shows exact saved snapshots, statuses and read-only detail without modifying the draft', async () => {
    const user = userEvent.setup();
    const api = makeApi({
      partyInvoiceHistory: vi.fn().mockResolvedValue(history),
      getInvoice: vi.fn().mockResolvedValue({
        ...record,
        invoiceNumber: 'OLD-1',
        imported: {
          sourceId: 'synthetic-source',
          batchId: 'synthetic-batch',
          sourceVersion: '1',
          sourceState: 'ACTIVE',
          taxPaise: '0',
          settlementDiscountPaise: '0',
          paymentTerms: 'Credit',
          dispatchStatus: '',
          unresolvedItemLines: [1],
        },
        lines: [
          {
            ...record.lines[0],
            itemName: 'Saved historical description',
            ratePaise: '123456789012345',
          },
        ],
      }),
    });
    renderEditor(api);
    const region = screen.getByRole('region', {
      name: 'Party recent invoices',
    });
    expect(await within(region).findByText('Partially paid')).toBeVisible();
    expect(
      within(region).getByText('Saved historical description'),
    ).toBeVisible();
    expect(
      within(region).getByText(/Unresolved Item \(saved description only\)/),
    ).toBeVisible();
    expect(within(region).getByText('₹12,34,56,78,90,123.45')).toBeVisible();
    await user.click(within(region).getByRole('button', { name: 'OLD-1' }));
    expect(await screen.findByRole('dialog')).toHaveTextContent(
      'Read-only saved invoice',
    );
    await user.keyboard('{Escape}');
    expect(within(region).getByRole('button', { name: 'OLD-1' })).toHaveFocus();
    expect(screen.getByRole('textbox', { name: 'Rate 1' })).toHaveValue('4.20');
    expect(api.createInvoice).not.toHaveBeenCalled();
  });
  it('does not display a late previous-Party history response', async () => {
    let resolve: (value: PartyInvoiceHistory) => void = () => undefined;
    const api = makeApi({
      partyInvoiceHistory: vi
        .fn()
        .mockImplementationOnce(
          () =>
            new Promise((done) => {
              resolve = done;
            }),
        )
        .mockResolvedValue({ invoices: [], latestEligibleInvoiceId: null }),
    });
    const view = render(<PartyHistory key="p1" api={api} partyId="p1" />);
    view.rerender(<PartyHistory key="p2" api={api} partyId="p2" />);
    expect(await screen.findByText(/No invoice history/)).toBeVisible();
    await act(async () => resolve(history));
    expect(api.getInvoice).not.toHaveBeenCalled();
    expect(
      screen.queryByRole('button', { name: 'OLD-1' }),
    ).not.toBeInTheDocument();
  });
  it('loads on Rate focus, retains manual text, and uses a historical rate with keyboard', async () => {
    const user = userEvent.setup();
    const api = makeApi({
      itemRateHistory: vi
        .fn()
        .mockResolvedValue([rate, { ...rate, position: 1 }]),
    });
    renderEditor(api);
    const input = screen.getByRole('textbox', { name: 'Rate 1' });
    await user.clear(input);
    await user.type(input, '8.88');
    await waitFor(() =>
      expect(api.itemRateHistory).toHaveBeenCalledWith('p1', 'i1'),
    );
    expect(input).toHaveValue('8.88');
    await user.keyboard('{Alt>}{ArrowDown}{/Alt}');
    const dialog = await screen.findByRole('dialog');
    fireEvent.keyDown(window, { key: 'F8' });
    fireEvent.keyDown(window, { key: 'F9' });
    expect(api.createInvoice).not.toHaveBeenCalled();
    expect(
      within(dialog).getAllByRole('button', { name: /^Use / }),
    ).toHaveLength(2);
    await user.tab();
    expect(
      within(dialog).getAllByRole('button', { name: /^Use / })[0],
    ).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(input).toHaveValue('123.45');
    expect(input).toHaveFocus();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Qty 1' })).toHaveValue('25');
  });
  it('shows an explicit master fallback and retries failed lookups', async () => {
    const user = userEvent.setup();
    const api = makeApi({
      itemRateHistory: vi
        .fn()
        .mockRejectedValueOnce(new Error('offline'))
        .mockResolvedValue([]),
    });
    renderEditor(api);
    await user.click(screen.getByRole('textbox', { name: 'Rate 1' }));
    await user.click(
      screen.getByRole('button', { name: 'Rate history row 1' }),
    );
    expect(
      await screen.findByText(/No history for this Party and Item/),
    ).toBeVisible();
    await user.keyboard('{Escape}');
    expect(screen.getByRole('textbox', { name: 'Rate 1' })).toHaveValue('4.20');
  });
  it('invalidates old history when the Party changes while retaining the manual rate', async () => {
    const user = userEvent.setup();
    let resolve: (value: ItemRateHistory[]) => void = () => undefined;
    const api = makeApi({
      itemRateHistory: vi.fn().mockImplementation((partyId: string) =>
        partyId === 'p1'
          ? new Promise((done) => {
              resolve = done;
            })
          : Promise.resolve([
              { ...rate, invoiceNumber: 'PARTY-2', ratePaise: '555' },
            ]),
      ),
    });
    renderEditor(api);
    await user.click(screen.getByRole('textbox', { name: 'Rate 1' }));
    await user.clear(screen.getByRole('textbox', { name: 'Rate 1' }));
    await user.type(screen.getByRole('textbox', { name: 'Rate 1' }), '9.99');
    await user.click(screen.getByRole('combobox', { name: 'Party' }));
    await user.type(screen.getByRole('combobox', { name: 'Party' }), 'Second');
    await user.keyboard('{Enter}');
    await user.click(screen.getByRole('textbox', { name: 'Rate 1' }));
    await user.keyboard('{Alt>}{ArrowDown}{/Alt}');
    expect(await screen.findByText(/PARTY-2/)).toBeVisible();
    await act(async () => resolve([rate]));
    expect(screen.queryByText(/OLD-1/)).not.toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.getByRole('textbox', { name: 'Rate 1' })).toHaveValue('9.99');
  });
  it('an explicit Use invalidates a still-pending automatic last rate', async () => {
    const user = userEvent.setup();
    let resolve: (value: string) => void = () => undefined;
    const api = makeApi({
      lastRate: vi.fn().mockImplementation(
        () =>
          new Promise((done) => {
            resolve = done;
          }),
      ),
      itemRateHistory: vi.fn().mockResolvedValue([rate]),
    });
    renderEditor(api);
    await user.click(screen.getByRole('combobox', { name: 'Item 1' }));
    await user.type(
      screen.getByRole('combobox', { name: 'Item 1' }),
      'Synthetic',
    );
    await user.keyboard('{Enter}');
    await user.click(screen.getByRole('textbox', { name: 'Rate 1' }));
    await user.keyboard('{Alt>}{ArrowDown}{/Alt}');
    await user.tab();
    await user.keyboard('{Enter}');
    await act(async () => resolve('99999'));
    expect(screen.getByRole('textbox', { name: 'Rate 1' })).toHaveValue(
      '123.45',
    );
    expect(screen.getByText('Custom rate')).toBeVisible();
  });
  it('ignores historical rates from a removed row when its index is reused', async () => {
    const user = userEvent.setup();
    let resolve: (value: ItemRateHistory[]) => void = () => undefined;
    const api = makeApi({
      itemRateHistory: vi
        .fn()
        .mockImplementationOnce(
          () =>
            new Promise((done) => {
              resolve = done;
            }),
        )
        .mockResolvedValue([{ ...rate, invoiceNumber: 'REUSED-ROW' }]),
    });
    renderEditor(api, { ...draft, lines: [draft.lines[0], draft.lines[0]] });
    await user.click(screen.getByRole('textbox', { name: 'Rate 1' }));
    await user.click(screen.getByRole('button', { name: 'Remove row 1' }));
    await user.click(screen.getByRole('textbox', { name: 'Rate 1' }));
    await user.keyboard('{Alt>}{ArrowDown}{/Alt}');
    expect(await screen.findByText(/REUSED-ROW/)).toBeVisible();
    await act(async () => resolve([rate]));
    expect(screen.queryByText(/OLD-1/)).not.toBeInTheDocument();
    expect(screen.getByText(/REUSED-ROW/)).toBeVisible();
  });
});
