import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type {
  ItemSalesTracePage,
  ItemSalesTraceRow,
} from '../../../../../packages/contracts';
import { item, makeApi } from '../invoice-entry/InvoiceEditor.fixtures';
import { ItemSalesTrace } from './ItemSalesTrace';

const row: ItemSalesTraceRow = {
  invoiceId: 'synthetic-invoice',
  invoiceNumber: 'INV-नमूना',
  invoiceDate: '2026-11-01',
  imported: true,
  position: 0,
  quantity: '0.375',
  unit: 'kg',
  ratePaise: '9007199254740993',
  amountPaise: '3377699720527872',
  partyName: 'Saved नमूना 客户',
};

describe('read-only Item sales trace', () => {
  it('renders saved exact values and repeated occurrences and opens the existing invoice by keyboard', async () => {
    const user = userEvent.setup();
    const api = makeApi({
      itemSalesTrace: vi.fn().mockResolvedValue({
        rows: [row, { ...row, position: 1, imported: false }],
        hasMore: false,
      }),
    });
    const open = vi.fn();
    render(<ItemSalesTrace api={api} item={item} onOpenInvoice={open} />);
    expect(screen.getByRole('status')).toHaveTextContent(
      'Loading sales history',
    );
    const buttons = await screen.findAllByRole('button', {
      name: /Open invoice/,
    });
    expect(buttons).toHaveLength(2);
    const first = screen.getAllByRole('row')[1];
    for (const text of [
      'Saved नमूना 客户',
      '0.375 kg',
      '₹9,00,71,99,25,47,409.93',
      '₹3,37,76,99,72,05,278.72',
      'Imported',
    ])
      expect(within(first).getByText(text)).toBeVisible();
    expect(api.itemSalesTrace).toHaveBeenCalledExactlyOnceWith({
      itemId: item.id,
      offset: 0,
      limit: 25,
    });
    expect(screen.getByRole('button', { name: 'Next sales' })).toBeDisabled();
    await user.tab();
    await user.tab();
    expect(buttons[0]).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(open).toHaveBeenCalledExactlyOnceWith(row.invoiceId);
    expect(api.createInvoice).not.toHaveBeenCalled();
    expect(api.amendInvoice).not.toHaveBeenCalled();
    expect(api.createPayment).not.toHaveBeenCalled();
  });

  it('pages in bounded requests, hides stale rows while loading and allows Previous', async () => {
    const user = userEvent.setup();
    let resolve!: (value: ItemSalesTracePage) => void;
    const lookup = vi
      .fn()
      .mockResolvedValueOnce({ rows: [row], hasMore: true })
      .mockImplementationOnce(
        () =>
          new Promise<ItemSalesTracePage>((done) => {
            resolve = done;
          }),
      )
      .mockResolvedValue({ rows: [row], hasMore: true });
    render(
      <ItemSalesTrace
        api={makeApi({ itemSalesTrace: lookup })}
        item={item}
        onOpenInvoice={vi.fn()}
      />,
    );
    await screen.findByText('Showing 1–1 sales lines');
    await user.click(screen.getByRole('button', { name: 'Next sales' }));
    expect(
      screen.queryByRole('button', { name: /Open invoice/ }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Loading');
    expect(lookup).toHaveBeenLastCalledWith({
      itemId: item.id,
      offset: 25,
      limit: 25,
    });
    await act(async () =>
      resolve({ rows: [{ ...row, invoiceNumber: 'PAGE-2' }], hasMore: false }),
    );
    expect(await screen.findByText('Showing 26–26 sales lines')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Previous sales' }));
    await screen.findByText('Showing 1–1 sales lines');
    expect(lookup).toHaveBeenLastCalledWith({
      itemId: item.id,
      offset: 0,
      limit: 25,
    });
  });

  it('explains errors, retries and shows the empty state', async () => {
    const user = userEvent.setup();
    const lookup = vi
      .fn()
      .mockRejectedValueOnce(new Error('Synthetic read failure'))
      .mockResolvedValue({ rows: [], hasMore: false });
    render(
      <ItemSalesTrace
        api={makeApi({ itemSalesTrace: lookup })}
        item={item}
        onOpenInvoice={vi.fn()}
      />,
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Synthetic read failure',
    );
    await user.click(
      screen.getByRole('button', { name: 'Retry sales history' }),
    );
    expect(await screen.findByRole('status')).toHaveTextContent(
      'No issued sales lines',
    );
    expect(
      screen.getByRole('button', { name: 'Previous sales' }),
    ).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Next sales' })).toBeDisabled();
  });

  it('ignores late results after selecting a different Item', async () => {
    let resolve!: (value: ItemSalesTracePage) => void;
    const lookup = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<ItemSalesTracePage>((done) => {
            resolve = done;
          }),
      )
      .mockResolvedValue({ rows: [], hasMore: false });
    const api = makeApi({ itemSalesTrace: lookup });
    const view = render(
      <ItemSalesTrace
        key={item.id}
        api={api}
        item={item}
        onOpenInvoice={vi.fn()}
      />,
    );
    view.rerender(
      <ItemSalesTrace
        key="other"
        api={api}
        item={{ ...item, id: 'other', name: 'Other Item' }}
        onOpenInvoice={vi.fn()}
      />,
    );
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(
        'No issued sales lines',
      ),
    );
    await act(async () => resolve({ rows: [row], hasMore: true }));
    expect(screen.queryByText(row.partyName)).not.toBeInTheDocument();
    expect(lookup).toHaveBeenLastCalledWith({
      itemId: 'other',
      offset: 0,
      limit: 25,
    });
  });
});
