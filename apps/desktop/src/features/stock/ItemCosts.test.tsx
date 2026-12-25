import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import type {
  BillingApi,
  ItemCostList,
  ItemCostRow,
} from '../../../../../packages/contracts';
import { ToastProvider } from '../../components/SaveMessages';
import { ItemCosts } from './ItemCosts';

const row = (over: Partial<ItemCostRow>): ItemCostRow => ({
  itemId: 'spoon',
  itemName: 'Synthetic Spoon',
  unit: 'pcs',
  salePaise: '800000',
  lastBuyRatePaise: null,
  costMillipaise: null,
  status: 'MISSING',
  stockCostMissing: false,
  ...over,
});
const list: ItemCostList = {
  fromDate: '2026-11-26',
  toDate: '2026-12-25',
  salePaise: '10000000',
  knownPercent: 86,
  rows: [
    row({
      itemId: 'cup',
      itemName: 'Synthetic Cup',
      costMillipaise: '108000',
      lastBuyRatePaise: '100',
      status: 'AVERAGE',
    }),
    row({
      itemId: 'foil',
      itemName: 'Synthetic Foil',
      costMillipaise: '224000',
      lastBuyRatePaise: '224',
      status: 'ESTIMATED',
    }),
    row({}),
    row({ itemId: 'tissue', itemName: 'Synthetic Tissue' }),
  ],
};
const bills = (count: number, oldCostBills = 0) => ({
  bills: count,
  lines: count,
  oldCostBills,
});

function show(over: Partial<BillingApi> = {}, onlyMissing = false) {
  const api = {
    itemCosts: vi.fn().mockResolvedValue(list),
    previewCostFill: vi.fn().mockResolvedValue(bills(0)),
    fillCosts: vi.fn().mockResolvedValue(bills(40)),
    saveItemCosts: vi
      .fn()
      .mockResolvedValue({ typed: [{}], fixed: 1, oldBills: bills(12) }),
    ...over,
  };
  const onBack = vi.fn();
  const onDirty = vi.fn();
  render(
    <ToastProvider>
      <ItemCosts
        api={api as unknown as BillingApi}
        onlyMissing={onlyMissing}
        onBack={onBack}
        onDirty={onDirty}
      />
    </ToastProvider>,
  );
  return { api, onBack, onDirty, user: userEvent.setup() };
}
const box = (name: string) =>
  screen.findByRole('textbox', { name: `Cost Synthetic ${name}` });

it('shows every item with its cost and status, and starts in the first empty box', async () => {
  const { user, onBack } = show();
  expect(await box('Spoon')).toHaveFocus();
  expect(screen.getByTestId('cost-known')).toHaveTextContent(
    'Cost is set for 86% of your sale.',
  );
  const rows = screen.getAllByRole('row').slice(1);
  expect(rows.map((one) => one.textContent)).toEqual([
    'Synthetic Cup₹8,000.00₹1.00₹1.08 / pcsAverage Fix cost',
    'Synthetic Foil₹8,000.00₹2.24 / pcsEstimated ',
    'Synthetic Spoon₹8,000.00— / pcsCost missing ',
    'Synthetic Tissue₹8,000.00— / pcsCost missing ',
  ]);
  expect(await box('Foil')).toHaveValue('2.24');
  // The average is only read here.
  expect(within(rows[0]).queryByRole('textbox')).toBeNull();

  await user.selectOptions(
    screen.getByRole('combobox', { name: 'Items to show' }),
    'Cost missing only',
  );
  expect(screen.getAllByRole('row')).toHaveLength(3);
  await user.keyboard('{Escape}');
  expect(onBack).toHaveBeenCalledOnce();
});

it('saves with the keyboard only, and the old bills get the cost', async () => {
  const previewCostFill = vi.fn().mockResolvedValue(bills(12));
  const { api, user, onDirty } = show({ previewCostFill });
  await user.type(await box('Spoon'), '1.5');
  expect(onDirty).toHaveBeenLastCalledWith(true);
  await user.keyboard('{Enter}');
  expect(await box('Tissue')).toHaveFocus();
  await user.keyboard('0.9{Enter}');
  expect(screen.getByRole('button', { name: 'Save costs' })).toHaveFocus();
  expect(
    await screen.findByText('12 old bills will get these costs as Estimated.'),
  ).toBeVisible();
  const lines = [
    { itemId: 'spoon', costPaise: '150' },
    { itemId: 'tissue', costPaise: '90' },
  ];
  const fromDate = expect.stringMatching(/^\d{4}-04-01$/);
  expect(previewCostFill).toHaveBeenLastCalledWith({
    fromDate,
    lines,
    replaceEstimates: false,
  });
  await user.keyboard('{F8}');
  expect(
    await screen.findByText(
      'Item costs saved · 2 costs · 12 old bills with Estimated cost',
    ),
  ).toBeVisible();
  expect(api.saveItemCosts).toHaveBeenCalledExactlyOnceWith({
    idempotencyKey: expect.any(String),
    lines,
    oldBills: { fromDate, replaceEstimates: false },
  });
  expect(api.itemCosts).toHaveBeenCalledTimes(2);
  await waitFor(() => expect(onDirty).toHaveBeenLastCalledWith(false));
  // F8 with nothing new typed saves nothing.
  await user.keyboard('{F8}');
  expect(api.saveItemCosts).toHaveBeenCalledOnce();
});

it('keeps old bills as they are when the tick is off', async () => {
  const { api, user } = show({
    previewCostFill: vi.fn().mockResolvedValue(bills(40)),
  });
  const spoon = await box('Spoon');
  const known = { name: 'Give cost to 40 old bills' };
  expect(await screen.findByRole('button', known)).toBeVisible();
  await user.click(
    screen.getByRole('checkbox', { name: 'Give this cost to old bills' }),
  );
  expect(screen.getByText('Old bills stay as they are.')).toBeVisible();
  expect(screen.queryByRole('button', known)).toBeNull();
  await user.type(spoon, '1.5');
  await user.keyboard('{Control>}s{/Control}');
  await waitFor(() =>
    expect(api.saveItemCosts).toHaveBeenCalledWith(
      expect.objectContaining({ oldBills: null }),
    ),
  );
});

it('changes bills with an old cost only when that is ticked', async () => {
  const previewCostFill = vi.fn((input) =>
    Promise.resolve(input.replaceEstimates ? bills(5, 5) : bills(0, 5)),
  );
  const { api, user } = show({ previewCostFill });
  const foil = await box('Foil');
  await user.clear(foil);
  await user.type(foil, '2.5');
  const tick = await screen.findByRole('checkbox', {
    name: 'Also change 5 bills with an old cost',
  });
  expect(tick).not.toBeChecked();
  expect(screen.getByText('No old bill needs this cost.')).toBeVisible();
  await user.click(tick);
  expect(
    await screen.findByText('5 old bills will get this cost as Estimated.'),
  ).toBeVisible();
  await user.keyboard('{F8}');
  await waitFor(() =>
    expect(api.saveItemCosts).toHaveBeenCalledWith(
      expect.objectContaining({
        oldBills: expect.objectContaining({ replaceEstimates: true }),
      }),
    ),
  );
});

it('items with a cost give it to their old bills only on the button', async () => {
  const previewCostFill = vi.fn().mockResolvedValue(bills(40));
  const { api, user } = show({ previewCostFill });
  expect(
    await screen.findByText(
      '40 old bills have no cost, but the items have one now.',
    ),
  ).toBeVisible();
  // Save alone never does it.
  await user.keyboard('{F8}');
  expect(screen.getByRole('alert')).toHaveTextContent(
    'Type a cost for at least one item.',
  );
  expect(api.fillCosts).not.toHaveBeenCalled();
  await user.click(
    screen.getByRole('button', { name: 'Give cost to 40 old bills' }),
  );
  expect(
    await screen.findByText(
      'Item costs saved · 40 old bills with Estimated cost',
    ),
  ).toBeVisible();
  expect(api.fillCosts).toHaveBeenCalledExactlyOnceWith({
    idempotencyKey: expect.any(String),
    fill: { fromDate: expect.any(String), lines: [], knownCosts: true },
  });
});

it('a wrong cost or a refused save keeps what is typed and the request key', async () => {
  const saveItemCosts = vi.fn().mockRejectedValue('Synthetic problem');
  const { user } = show({ saveItemCosts }, true);
  const spoon = await box('Spoon');
  expect(screen.queryByRole('textbox', { name: /Foil/ })).toBeNull();
  await user.type(spoon, '0');
  await user.type(await box('Tissue'), '3{F8}');
  expect(screen.getByRole('alert')).toHaveTextContent(
    'Not saved. Synthetic Spoon: Cost must be more than 0.',
  );
  await waitFor(() => expect(spoon).toHaveFocus());
  expect(saveItemCosts).not.toHaveBeenCalled();

  await user.keyboard('2{F8}');
  expect(await screen.findByText('Not saved. Synthetic problem')).toBeVisible();
  expect(spoon).toHaveValue('2');
  await user.keyboard('{F8}');
  await waitFor(() => expect(saveItemCosts).toHaveBeenCalledTimes(2));
  const [[first], [second]] = saveItemCosts.mock.calls;
  expect(second).toEqual(first);
});

it('opened from a bill: shows its item, reaches its date, and a save goes back', async () => {
  const user = userEvent.setup();
  const onBillSaved = vi.fn().mockResolvedValue(undefined);
  const saveItemCosts = vi
    .fn()
    .mockResolvedValue({ typed: [{}], fixed: 0, oldBills: bills(1) });
  render(
    <ToastProvider>
      <ItemCosts
        api={
          {
            itemCosts: vi.fn().mockResolvedValue(list),
            previewCostFill: vi.fn().mockResolvedValue(bills(1)),
            saveItemCosts,
          } as unknown as BillingApi
        }
        forBill={{ itemName: 'Synthetic Tissue', date: '2025-12-31' }}
        onBack={vi.fn()}
        onBillSaved={onBillSaved}
      />
    </ToastProvider>,
  );
  expect(await box('Tissue')).toHaveFocus();
  expect(screen.getAllByRole('row')).toHaveLength(2);
  await user.keyboard('38{F8}');
  await waitFor(() => expect(onBillSaved).toHaveBeenCalledOnce());
  // The bill is older than this financial year, and still gets the cost.
  expect(saveItemCosts.mock.calls[0][0]).toMatchObject({
    lines: [{ itemId: 'tissue', costPaise: '3800' }],
    oldBills: { fromDate: '2025-12-31' },
  });
});
