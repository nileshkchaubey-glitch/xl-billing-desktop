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
  itemName: 'Saved Item',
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
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
    screen.getByRole('region', { name: /Item sales history/ }).focus();
    for (let step = 0; step < 5; step++) await user.tab();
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
    await user.click(screen.getByRole('button', { name: 'Next' }));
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
    await user.click(screen.getByRole('button', { name: 'Previous' }));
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
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('status')).toHaveTextContent(
      'No sales match these filters.',
    );
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
  });

  it('debounces combined name search, drops late rows and resets filters and paging', async () => {
    vi.useFakeTimers();
    try {
      let resolveEarlier!: (page: ItemSalesTracePage) => void;
      const lookup = vi
        .fn()
        .mockImplementationOnce(
          () =>
            new Promise<ItemSalesTracePage>((resolve) => {
              resolveEarlier = resolve;
            }),
        )
        .mockResolvedValue({
          rows: [{ ...row, invoiceNumber: 'LATEST' }],
          hasMore: false,
        });
      render(
        <ItemSalesTrace
          api={makeApi({ itemSalesTrace: lookup })}
          item={null}
          onOpenInvoice={vi.fn()}
        />,
      );
      const itemInput = screen.getByRole('textbox', { name: 'Item name' });
      const partyInput = screen.getByRole('textbox', { name: 'Party name' });
      expect(itemInput).toHaveFocus();
      expect(lookup).not.toHaveBeenCalled();
      fireEvent.change(itemInput, { target: { value: 'ca' } });
      fireEvent.change(itemInput, { target: { value: 'carton' } });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(180);
      });
      expect(lookup).toHaveBeenCalledTimes(1);
      fireEvent.change(partyInput, { target: { value: 'Syn cred' } });
      expect(screen.getByRole('status')).toHaveTextContent('Loading');
      await act(async () => {
        await vi.advanceTimersByTimeAsync(180);
      });
      expect(lookup).toHaveBeenCalledTimes(2);
      expect(lookup).toHaveBeenLastCalledWith({
        search: expect.objectContaining({
          itemName: 'carton',
          partyName: 'Syn cred',
        }),
        offset: 0,
        limit: 25,
      });
      expect(screen.getByText('LATEST')).toBeVisible();
      await act(async () => resolveEarlier({ rows: [row], hasMore: true }));
      expect(screen.queryByText(row.invoiceNumber)).not.toBeInTheDocument();
      expect(screen.getByText('LATEST')).toBeVisible();
      const savedRate = screen.getByRole('button', {
        name: 'Sort by Saved rate',
      });
      savedRate.focus();
      fireEvent.click(savedRate);
      expect(
        screen.getByRole('columnheader', { name: 'Saved rate' }),
      ).toHaveAttribute('aria-sort', 'ascending');
      expect(savedRate).toHaveFocus();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });
      expect(lookup).toHaveBeenLastCalledWith({
        search: expect.objectContaining({ sort: 'rate', descending: false }),
        offset: 0,
        limit: 25,
      });
      fireEvent.change(screen.getByLabelText('Bill dates'), {
        target: { value: 'Custom dates' },
      });
      fireEvent.change(screen.getByLabelText('From date'), {
        target: { value: '2026-12-02' },
      });
      fireEvent.change(screen.getByLabelText('To date'), {
        target: { value: '2026-12-01' },
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(180);
      });
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Choose a From date on or before the To date.',
      );
      expect(lookup).toHaveBeenCalledTimes(3);
      fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
      expect(itemInput).toHaveFocus();
      expect(itemInput).toHaveValue('');
      expect(partyInput).toHaveValue('');
      expect(screen.getByRole('status')).toHaveTextContent(
        'Type an Item or Party name',
      );
    } finally {
      vi.useRealTimers();
    }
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
        'No sales match these filters.',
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
