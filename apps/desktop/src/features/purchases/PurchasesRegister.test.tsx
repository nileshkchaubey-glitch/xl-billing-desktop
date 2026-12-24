import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { BillingApi } from '../../../../../packages/contracts';
import App from '../../app/App';
import { savedAt } from '../../lib/billVersions';
import { openPage } from '../../app/testNavigation';
import {
  activeTotals,
  loadAllPurchases,
  purchaseExportRows,
  purchaseState,
} from './purchaseRegisterModel';
import { purchasesApi, registerRows, summary } from './purchases.fixtures';

async function openRegister(api: BillingApi) {
  const user = userEvent.setup();
  render(<App api={api} />);
  await screen.findByRole('heading', { name: 'New Sale' });
  await openPage(user, 'Purchases');
  await screen.findByRole('heading', { name: 'Purchases' });
  await screen.findByText('4 matching / 4 saved purchases');
  return user;
}

const table = () => screen.getByRole('table', { name: /Purchase bills/ });
const bodyRows = () => within(table()).getAllByRole('row').slice(1, -1);
const totalRow = () =>
  within(table())
    .getByRole('rowheader', { name: /Total \(/ })
    .closest('tr')!;

describe('Purchases register', () => {
  it('lists every bill with status text and totals only active bills', async () => {
    await openRegister(purchasesApi());
    const rows = bodyRows();
    expect(rows).toHaveLength(4);
    // Newest first; status is text, not colour only.
    expect(rows[0]).toHaveTextContent('PUR/2026-27/000004');
    expect(rows[0]).toHaveTextContent('In bin');
    expect(rows[1]).toHaveTextContent('Cancelled');
    expect(rows[2]).toHaveTextContent('SB-2');
    expect(rows[2]).toHaveTextContent('Synthetic Packaging Mill');
    expect(rows[2]).toHaveTextContent('2 items');
    expect(rows[3]).toHaveTextContent('1 item');
    expect(rows[3]).toHaveTextContent('₹100.00');
    // Active: ₹100 + ₹200; cancelled and binned bills are not counted.
    expect(totalRow()).toHaveTextContent('Total (2 active)');
    expect(totalRow()).toHaveTextContent('₹300.00');
  });

  it('keeps the bills of one day in saved order (#228)', async () => {
    const billDate = '2026-12-05';
    // Rust gives the newest saved bill first; the ids are random.
    const rows = [
      summary(4, { id: 'f1', billDate }),
      summary(3, { id: '0a', billDate }),
      summary(2, { id: 'c7', billDate }),
      summary(1, { id: '1b', billDate }),
    ];
    const user = await openRegister(purchasesApi(rows));
    const shown = () =>
      bodyRows().map((row) => /00000\d/.exec(row.textContent)![0]);
    expect(shown()).toEqual(['000004', '000003', '000002', '000001']);
    await user.click(
      within(table()).getByRole('button', { name: /^Sort by .*[Dd]ate/ }),
    );
    expect(shown()).toEqual(['000001', '000002', '000003', '000004']);
  });

  it('searches by our no., supplier bill no. and supplier, and filters by status and date', async () => {
    const user = await openRegister(purchasesApi());
    const search = screen.getByRole('textbox', { name: 'Search purchases' });
    await user.type(search, '000002');
    expect(bodyRows()).toHaveLength(1);
    await user.clear(search);
    await user.type(search, 'sb-3');
    expect(bodyRows()).toHaveLength(1);
    expect(bodyRows()[0]).toHaveTextContent('PUR/2026-27/000003');
    await user.clear(search);
    await user.type(search, 'packaging mill');
    expect(bodyRows()).toHaveLength(1);
    expect(totalRow()).toHaveTextContent('₹200.00');
    await user.clear(search);

    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Purchase status' }),
      'In bin',
    );
    expect(bodyRows()).toHaveLength(1);
    expect(bodyRows()[0]).toHaveTextContent('PUR/2026-27/000004');
    expect(totalRow()).toHaveTextContent('Total (0 active)');
    const status = screen.getByRole('combobox', { name: 'Purchase status' });
    expect(
      within(status).getByRole('option', { name: 'Active (2)' }),
    ).toBeInTheDocument();
    await user.selectOptions(status, 'Active');
    expect(bodyRows()).toHaveLength(2);

    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Bill date range' }),
      'Choose dates',
    );
    await user.type(screen.getByLabelText('Purchase from date'), '2026-12-02');
    expect(bodyRows()).toHaveLength(1);
    expect(bodyRows()[0]).toHaveTextContent('PUR/2026-27/000002');
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(bodyRows()).toHaveLength(4);
  });

  it('opens a bill with Enter and Back returns to the register with its filters', async () => {
    const api = purchasesApi();
    const user = await openRegister(api);
    await user.type(
      screen.getByRole('textbox', { name: 'Search purchases' }),
      'PUR/2026-27/00000',
    );
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Purchase status' }),
      'Active',
    );
    // Down from search: the first active row (newest) is PUR-2.
    await user.click(screen.getByRole('textbox', { name: 'Search purchases' }));
    await user.keyboard('{ArrowDown}');
    expect(
      screen.getByRole('button', { name: 'Open purchase PUR/2026-27/000002' }),
    ).toHaveFocus();
    await user.keyboard('{ArrowDown}{Enter}');
    expect(
      await screen.findByRole('heading', { name: 'PUR/2026-27/000001' }),
    ).toBeVisible();
    expect(api.getPurchase).toHaveBeenCalledWith('pur-1');

    await user.click(screen.getByRole('button', { name: 'Back to Purchases' }));
    await screen.findByRole('heading', { name: 'Purchases' });
    await screen.findByText('2 matching / 4 saved purchases');
    expect(
      screen.getByRole('textbox', { name: 'Search purchases' }),
    ).toHaveValue('PUR/2026-27/00000');
    expect(
      screen.getByRole('combobox', { name: 'Purchase status' }),
    ).toHaveValue('Active');
    // The bill opened last has focus again.
    await waitFor(() =>
      expect(
        screen.getByRole('button', {
          name: 'Open purchase PUR/2026-27/000001',
        }),
      ).toHaveFocus(),
    );
  });

  it('shows a load error with Try again', async () => {
    const listPurchases = vi
      .fn()
      .mockRejectedValueOnce(new Error('Synthetic read failure'))
      .mockResolvedValue({
        rows: [summary(1)],
        totalRows: 1,
        activeTotalPaise: '10000',
      });
    const user = userEvent.setup();
    render(<App api={purchasesApi(registerRows, { listPurchases })} />);
    await screen.findByRole('heading', { name: 'New Sale' });
    await openPage(user, 'Purchases');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Synthetic read failure',
    );
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(
      await screen.findByText('1 matching / 1 saved purchases'),
    ).toBeVisible();
  });
});

describe('Purchases register model', () => {
  it('shows the saved time in India', () => {
    // 20:00 UTC on 10 Dec is 1:30 am on 11 Dec.
    expect(savedAt('2026-12-10T20:00:00.000Z')).toBe('11/12/2026, 01:30 am');
    expect(savedAt('not a time')).toBe('not a time');
  });

  it('reads every page of list_purchases', async () => {
    const rows = Array.from({ length: 501 }, (_, index) =>
      summary(1, { id: `p${index}` }),
    );
    const listPurchases = vi
      .fn()
      .mockImplementation(async ({ offset, limit }) => ({
        rows: rows.slice(offset, offset + limit),
        totalRows: rows.length,
        activeTotalPaise: '0',
      }));
    expect(await loadAllPurchases({ listPurchases })).toHaveLength(501);
    expect(listPurchases).toHaveBeenCalledTimes(2);
    expect(listPurchases).toHaveBeenLastCalledWith({ offset: 500, limit: 500 });
  });

  it('exports the filtered rows with status text and the active total', () => {
    expect(registerRows.map(purchaseState)).toEqual([
      'Active',
      'Active',
      'Cancelled',
      'In bin',
    ]);
    expect(activeTotals(registerRows)).toEqual({
      count: 2,
      totalPaise: 30000n,
    });
    expect(purchaseExportRows(registerRows)).toEqual([
      [
        'Sr. No.',
        'Date',
        'Our no.',
        'Supplier bill no.',
        'Supplier',
        'Items',
        'Total',
        'Status',
      ],
      [
        '1',
        '01/12/2026',
        'PUR/2026-27/000001',
        'SB-1',
        'Synthetic Supplier',
        '1',
        '100.00',
        'Active',
      ],
      [
        '2',
        '02/12/2026',
        'PUR/2026-27/000002',
        'SB-2',
        'Synthetic Packaging Mill',
        '2',
        '200.00',
        'Active',
      ],
      [
        '3',
        '03/12/2026',
        'PUR/2026-27/000003',
        'SB-3',
        'Synthetic Supplier',
        '3',
        '300.00',
        'Cancelled',
      ],
      [
        '4',
        '04/12/2026',
        'PUR/2026-27/000004',
        'SB-4',
        'Synthetic Supplier',
        '4',
        '400.00',
        'In bin',
      ],
      ['Total (2 active)', '', '', '', '', '', '300.00', ''],
    ]);
  });
});
