import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import {
  business,
  item,
  makeApi,
} from '../features/invoice-entry/InvoiceEditor.fixtures';
import App from './App';
import { openPage } from './testNavigation';

const stockRow = {
  itemId: item.id,
  itemName: item.name,
  unit: 'pcs',
  qtyPrecision: 0,
  active: true,
  qty: '0',
  valuePaise: '0',
  unitCostMillipaise: null,
  costMissing: false,
  hasOpening: false,
  hasMovements: false,
  purchaseRatePaise: null,
  minStock: null,
};
const cost = {
  itemId: item.id,
  itemName: item.name,
  unit: 'pcs',
  salePaise: '0',
  lastBuyRatePaise: null,
  costMillipaise: null,
  status: 'MISSING',
  stockCostMissing: false,
};
const counted = { ...stockRow, qty: '5', hasOpening: true, hasMovements: true };

it.each([
  {
    page: 'Opening stock',
    field: `Qty ${item.name}`,
    list: { startDate: null, rows: [stockRow] },
    text: 'The opening stock is not saved.',
  },
  {
    page: 'Stock Count',
    field: `Counted ${item.name}`,
    list: { startDate: '2026-12-01', rows: [counted] },
    text: 'This stock count is not saved.',
  },
  {
    page: 'Item costs',
    field: `Cost ${item.name}`,
    list: { startDate: null, rows: [] },
    text: 'This cost list is not saved.',
  },
])(
  '$page asks before a page link or Esc loses what is typed (#136)',
  async ({ page, field, list, text }) => {
    const user = userEvent.setup();
    const api = makeApi({
      bootstrap: vi.fn().mockResolvedValue({
        business,
        parties: [],
        items: [item],
        invoices: [],
        draft: null,
      }),
      itemStock: vi.fn().mockResolvedValue(list),
      itemCosts: vi
        .fn()
        .mockResolvedValue({ knownPercent: null, rows: [cost] }),
      previewCostFill: vi
        .fn()
        .mockResolvedValue({ bills: 0, lines: 0, oldCostBills: 0 }),
      listStockCorrections: vi
        .fn()
        .mockResolvedValue({ rows: [], totalRows: 0 }),
    });
    render(<App api={api} />);
    await openPage(user, page);
    const cell = await screen.findByRole('textbox', { name: field });
    await user.type(cell, '3');

    await openPage(user, 'Parties');
    expect(
      screen.getByRole('dialog', { name: 'Discard changes?' }),
    ).toHaveTextContent(text);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(cell).toHaveValue('3');

    await user.click(cell);
    await user.keyboard('{Escape}');
    await user.click(await screen.findByRole('button', { name: 'Discard' }));
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Items' })).toBeVisible(),
    );
    // Nothing is held back: the next page opens without a question.
    await openPage(user, 'Parties');
    expect(screen.queryByRole('dialog')).toBeNull();
  },
);
