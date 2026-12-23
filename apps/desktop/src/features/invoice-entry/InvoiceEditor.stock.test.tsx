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
  ItemStockList,
  StockWarning,
} from '../../../../../packages/contracts';
import App from '../../app/App';
import { InvoiceEditor } from './InvoiceEditor';
import {
  business,
  draft,
  item,
  makeApi,
  party,
  record,
  renderEditor,
} from './InvoiceEditor.fixtures';

// Display-only stock hints (#96): stock never blocks save, moves focus or adds
// tab stops. Draft line: Synthetic Item, Open Box, Qty 25, bill 15/10/2026.
function stockList(qty: string, over: Partial<ItemStockList> = {}) {
  return {
    startDate: '2026-10-01',
    rows: [
      {
        itemId: item.id,
        itemName: item.name,
        unit: item.unit,
        qtyPrecision: 0,
        active: true,
        qty,
        valuePaise: '0',
        unitCostMillipaise: null,
        costMissing: false,
        hasOpening: true,
        hasMovements: true,
        purchaseRatePaise: null,
        minStock: null,
      },
    ],
    ...over,
  } satisfies ItemStockList;
}
const shortWarning: StockWarning = {
  itemId: item.id,
  itemName: item.name,
  unit: item.unit,
  beforeQty: '20',
  afterQty: '-5',
  costStatus: 'ESTIMATED',
};

async function renderWithStock(
  list: ItemStockList,
  over: Partial<BillingApi> = {},
  initialDraft: InvoiceInput | null = draft,
) {
  const api = makeApi({
    itemStock: vi.fn().mockResolvedValue(list),
    ...over,
  });
  const view = renderEditor(api, initialDraft);
  await waitFor(() => expect(api.itemStock).toHaveBeenCalledOnce());
  await act(async () => undefined);
  return { api, ...view };
}

/** Accessible names of the controls reached by Tab from Item 1. */
async function tabOrderFromItem(steps: number) {
  const user = userEvent.setup();
  screen.getByRole('combobox', { name: 'Item 1' }).focus();
  const order: string[] = [];
  for (let step = 0; step < steps; step += 1) {
    const active = document.activeElement as HTMLElement;
    order.push(
      active.getAttribute('aria-label') ?? active.textContent?.trim() ?? '',
    );
    await user.tab();
  }
  return order;
}

describe('New Sale stock hint (display only)', () => {
  it('shows nothing before stock starts', async () => {
    await renderWithStock({ startDate: null, rows: [] });
    expect(screen.queryByText(/Stock now/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Short:/)).not.toBeInTheDocument();
  });

  it('shows nothing for an Item without stock rows or a bill before the stock start date', async () => {
    const list = stockList('30');
    list.rows[0].hasMovements = false;
    const first = await renderWithStock(list);
    expect(screen.queryByText(/Stock now/)).not.toBeInTheDocument();
    first.unmount();
    await renderWithStock(stockList('30', { startDate: '2026-11-01' }));
    expect(screen.queryByText(/Stock now/)).not.toBeInTheDocument();
  });

  it('shows stock now after stock started, without a short chip when enough', async () => {
    await renderWithStock(stockList('30'));
    expect(screen.getByText('Stock now 30 pcs')).toBeInTheDocument();
    expect(screen.queryByText(/Short:/)).not.toBeInTheDocument();
  });

  it('shows a text short chip that sums the same Item across lines, and is never focusable', async () => {
    await renderWithStock(
      stockList('30'),
      {},
      {
        ...draft,
        lines: [draft.lines[0], { ...draft.lines[0], packs: '2', qty: '5' }],
      },
    );
    // 30 − (25 + 2 × 5) = −5, shown on both lines of the Item.
    const chips = screen.getAllByText('Short: will be −5 pcs');
    expect(chips).toHaveLength(2);
    for (const chip of chips) {
      const hint = chip.closest('.line-stock') as HTMLElement;
      for (const node of [chip, hint]) {
        expect(node).not.toHaveAttribute('tabindex');
        expect(node).not.toHaveAttribute('role');
        expect(node.closest('button, a, [tabindex]')).toBeNull();
      }
    }
    // Typing a smaller Qty clears the chip live; focus stays in Qty.
    const qty = screen.getByRole('textbox', { name: 'Qty 1' });
    const user = userEvent.setup();
    await user.clear(qty);
    await user.type(qty, '10');
    expect(qty).toHaveFocus();
    expect(screen.queryByText(/Short:/)).not.toBeInTheDocument();
  });

  it('marks the Item box and reads the stock with Packs and Qty (#208)', async () => {
    await renderWithStock(stockList('20'));
    expect(screen.getByText('Short')).toHaveAttribute('aria-hidden', 'true');
    for (const name of ['Packs 1', 'Qty 1'])
      expect(screen.getByRole('textbox', { name })).toHaveAccessibleDescription(
        /Stock now 20 pcs\s*Short: will be −5 pcs/,
      );
  });

  it('keeps the exact Tab order through the line', async () => {
    const plain = await renderWithStock({ startDate: null, rows: [] });
    const before = await tabOrderFromItem(6);
    plain.unmount();
    await renderWithStock(stockList('20'));
    expect(screen.getByText('Short: will be −5 pcs')).toBeInTheDocument();
    const after = await tabOrderFromItem(6);
    expect(after).toEqual(before);
    // Same sequence as the existing New Sale key tests.
    expect(after.slice(0, 5)).toEqual([
      'Item 1',
      'Packs 1',
      'Qty 1',
      'Rate 1',
      'Remove row 1',
    ]);
  });

  it('never blocks save and passes saved-bill warnings as one short line', async () => {
    const { api, saved } = await renderWithStock(stockList('20'), {
      invoiceStockWarnings: vi.fn().mockResolvedValue([shortWarning]),
    });
    expect(screen.getByText('Short: will be −5 pcs')).toBeInTheDocument();
    await act(async () => {
      fireEvent.keyDown(window, { key: 'F8' });
    });
    await waitFor(() =>
      expect(saved).toHaveBeenCalledWith(
        record,
        false,
        'Stock now short: Synthetic Item 20 → −5 pcs',
      ),
    );
    expect(api.createInvoice).toHaveBeenCalledOnce();
    expect(api.invoiceStockWarnings).toHaveBeenCalledWith(record.id);
  });

  it('keeps the normal save result when there are no warnings or the read fails', async () => {
    const empty = await renderWithStock(stockList('30'));
    await act(async () => {
      fireEvent.keyDown(window, { key: 'F8' });
    });
    await waitFor(() =>
      expect(empty.saved).toHaveBeenCalledWith(record, false),
    );
    empty.unmount();
    const failing = await renderWithStock(stockList('30'), {
      invoiceStockWarnings: vi.fn().mockRejectedValue(new Error('locked')),
    });
    await act(async () => {
      fireEvent.keyDown(window, { key: 'F9' });
    });
    await waitFor(() =>
      expect(failing.saved).toHaveBeenCalledWith(record, true),
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('does not read warnings before stock starts', async () => {
    const { api, saved } = await renderWithStock({ startDate: null, rows: [] });
    await act(async () => {
      fireEvent.keyDown(window, { key: 'F8' });
    });
    await waitFor(() => expect(saved).toHaveBeenCalledWith(record, false));
    expect(api.invoiceStockWarnings).not.toHaveBeenCalled();
  });

  it('shows no stock on Edit Invoice', async () => {
    const api = makeApi({
      itemStock: vi.fn().mockResolvedValue(stockList('1')),
    });
    render(
      <InvoiceEditor
        api={api}
        parties={[party]}
        items={[item]}
        initialDraft={null}
        editingInvoice={record}
        onParty={vi.fn()}
        onItem={vi.fn()}
        onDirty={vi.fn()}
        onBusy={vi.fn()}
        onSaved={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    await act(async () => undefined);
    expect(api.itemStock).not.toHaveBeenCalled();
    expect(screen.queryByText(/Stock now/)).not.toBeInTheDocument();
  });

  it('shows the saved-bill warning in the existing message area', async () => {
    const user = userEvent.setup();
    const api = makeApi({
      bootstrap: vi.fn().mockResolvedValue({
        business,
        parties: [party],
        items: [item],
        invoices: [],
        draft,
      }),
      itemStock: vi.fn().mockResolvedValue(stockList('20')),
      invoiceStockWarnings: vi.fn().mockResolvedValue([shortWarning]),
    });
    render(<App api={api} />);
    await user.click(
      await screen.findByRole('button', { name: 'Resume draft' }),
    );
    expect(
      await screen.findByText('Short: will be −5 pcs'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Save invoice/ }));
    expect(
      await screen.findByRole('heading', { name: record.invoiceNumber }),
    ).toBeInTheDocument();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Stock now short: Synthetic Item 20 → −5 pcs',
    );
  });
});
