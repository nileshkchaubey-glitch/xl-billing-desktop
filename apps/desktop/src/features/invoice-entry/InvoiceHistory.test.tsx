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
      'Saved invoice · Read-only',
    );
    const preview = within(screen.getByRole('dialog')).getByTestId(
      'invoice-print',
    );
    expect(preview).toHaveClass('paper-a5');
    expect(preview).toHaveTextContent('Saved historical description');
    expect(preview).toHaveTextContent('₹12,34,56,78,90,123.45');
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
  it('opens on Tab to Rate without stealing focus, retains manual text, and uses a price with keyboard', async () => {
    const user = userEvent.setup();
    const api = makeApi({
      itemRateHistory: vi
        .fn()
        .mockResolvedValue([rate, { ...rate, position: 1 }]),
    });
    renderEditor(api);
    const input = screen.getByRole('textbox', { name: 'Rate 1' });
    await user.click(screen.getByRole('textbox', { name: 'Qty 1' }));
    await user.tab();
    const dialog = await screen.findByRole('dialog');
    expect(input).toHaveFocus();
    expect(dialog).toHaveAttribute('aria-modal', 'false');
    await user.clear(input);
    await user.type(input, '8.88');
    await waitFor(() =>
      expect(api.itemRateHistory).toHaveBeenCalledWith('p1', 'i1'),
    );
    expect(input).toHaveValue('8.88');
    await user.keyboard('{Alt>}{ArrowDown}{/Alt}');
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
  it('retries failed lookups on refocus and shows no empty history UI', async () => {
    const user = userEvent.setup();
    const api = makeApi({
      itemRateHistory: vi
        .fn()
        .mockRejectedValueOnce(new Error('offline'))
        .mockResolvedValue([]),
    });
    renderEditor(api);
    await user.click(screen.getByRole('textbox', { name: 'Rate 1' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Focus Rate again to retry',
    );
    await user.keyboard('{Alt>}{ArrowDown}{/Alt}{Tab}');
    expect(screen.getByRole('button', { name: 'Remove row 1' })).toHaveFocus();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await user.click(screen.getByRole('textbox', { name: 'Qty 1' }));
    await user.tab();
    await waitFor(() => expect(api.itemRateHistory).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(
      screen.queryByText(/No history for this Party and Item/),
    ).not.toBeInTheDocument();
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
    expect(screen.queryByText('Custom rate')).not.toBeInTheDocument();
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

  it('keeps normal Tab, Shift+Tab and Enter row entry, with no inline helpers', async () => {
    const user = userEvent.setup();
    renderEditor(
      makeApi({ itemRateHistory: vi.fn().mockResolvedValue([rate]) }),
      {
        ...draft,
        lines: [{ ...draft.lines[0], packs: '2' }],
      },
    );
    const input = screen.getByRole('textbox', { name: 'Rate 1' });
    await user.click(input);
    await screen.findByRole('dialog');
    expect(
      screen.queryByRole('button', { name: /History/i }),
    ).not.toBeInTheDocument();
    for (const label of ['Parcels', 'per pack', 'Last Party rate'])
      expect(screen.queryByText(label)).not.toBeInTheDocument();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Remove row 1' })).toHaveFocus();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await user.tab({ shift: true });
    expect(input).toHaveFocus();
    await screen.findByRole('dialog');
    await user.tab({ shift: true });
    expect(screen.getByRole('textbox', { name: 'Qty 1' })).toHaveFocus();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await user.tab();
    await screen.findByRole('dialog');
    await user.keyboard('{Enter}');
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: 'Item 2' })).toHaveFocus(),
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(input).toHaveValue('4.20');
  });

  it('keeps mouse Use inside the popup and changes only its row', async () => {
    const user = userEvent.setup();
    renderEditor(
      makeApi({
        itemRateHistory: vi
          .fn()
          .mockResolvedValue(
            Array.from({ length: 6 }, (_, position) => ({ ...rate, position })),
          ),
      }),
      { ...draft, lines: [draft.lines[0], draft.lines[0]] },
    );
    const input = screen.getByRole('textbox', { name: 'Rate 2' });
    await user.click(input);
    const dialog = await screen.findByRole('dialog');
    const choices = within(dialog).getAllByRole('button', { name: /^Use / });
    expect(choices).toHaveLength(5);
    await user.click(
      within(dialog).getByRole('columnheader', { name: 'Rate' }),
    );
    expect(dialog).toBeInTheDocument();
    expect(input).toHaveFocus();
    await user.click(choices[1]);
    expect(input).toHaveValue('123.45');
    expect(input).toHaveFocus();
    expect(screen.getByRole('textbox', { name: 'Rate 1' })).toHaveValue('4.20');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Qty 2' })).toHaveValue('25');
  });

  it('closes with Escape from Rate or popup without reopening, and exits choices in row Tab order', async () => {
    const user = userEvent.setup();
    renderEditor(
      makeApi({ itemRateHistory: vi.fn().mockResolvedValue([rate]) }),
    );
    const input = screen.getByRole('textbox', { name: 'Rate 1' });
    await user.click(input);
    await screen.findByRole('dialog');
    await user.keyboard('{Escape}');
    expect(input).toHaveFocus();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await user.keyboard('{Alt>}{ArrowDown}{/Alt}{Tab}');
    expect(screen.getByRole('button', { name: /^Use / })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(input).toHaveFocus();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await user.keyboard('{Alt>}{ArrowDown}{/Alt}{Tab}');
    await user.tab({ shift: true });
    expect(input).toHaveFocus();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await user.keyboard('{Alt>}{ArrowDown}{/Alt}{Tab}{Tab}');
    expect(screen.getByRole('button', { name: 'Remove row 1' })).toHaveFocus();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it.each(['blur', 'Escape'])(
    'does not reopen for late rates after %s',
    async (dismiss) => {
      const user = userEvent.setup();
      let resolve: (value: ItemRateHistory[]) => void = () => undefined;
      renderEditor(
        makeApi({
          itemRateHistory: vi.fn().mockImplementation(
            () =>
              new Promise((done) => {
                resolve = done;
              }),
          ),
        }),
      );
      await user.click(screen.getByRole('textbox', { name: 'Rate 1' }));
      if (dismiss === 'blur')
        await user.click(screen.getByRole('textbox', { name: 'Qty 1' }));
      else await user.keyboard('{Escape}');
      await act(async () => resolve([rate]));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    },
  );

  it.each([
    ['F8', false],
    ['F9', true],
  ] as const)(
    'preserves %s save from Rate with prices open',
    async (key, print) => {
      const user = userEvent.setup();
      const api = makeApi({
        itemRateHistory: vi.fn().mockResolvedValue([rate]),
      });
      const { saved } = renderEditor(api);
      await user.click(screen.getByRole('textbox', { name: 'Rate 1' }));
      await screen.findByRole('dialog');
      fireEvent.keyDown(screen.getByRole('textbox', { name: 'Rate 1' }), {
        key,
      });
      await waitFor(() => expect(saved).toHaveBeenCalledWith(record, print));
      expect(api.createInvoice).toHaveBeenCalledTimes(1);
      expect(api.createInvoice).toHaveBeenCalledWith(draft);
    },
  );
});
