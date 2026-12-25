import { expect, test } from '@playwright/test';
import type {
  Invoice,
  InvoiceProfit,
  Item,
  ItemCostList,
} from '../../packages/contracts';
import {
  assertNoSeriousAccessibilityIssues,
  backendCommand,
  goToPage,
  seedMasters,
  syntheticInvoice,
} from './helpers';

test.beforeEach(async ({ request }) => {
  expect((await request.post('/__test/reset')).ok()).toBe(true);
});

const today = () =>
  new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

// #243: a shop gets profit from the first day. Costs in one list, also for the
// bills saved before, with the keyboard only.
test('item costs: fill the missing costs, and old bills get an Estimated profit', async ({
  page,
  request,
}) => {
  const { party, items } = await seedMasters(request);
  const straw = await backendCommand<Item>(request, 'create_item', {
    input: {
      name: 'Demo Straw',
      unit: 'pcs',
      saleRatePaise: '100',
      qtyPrecision: 0,
      brand: '',
      packing: '',
    },
  });
  const [cup, bag, foil, spoon, tissue] = items;
  const sell = (item: Item, ratePaise: string, date: string, key: string) =>
    backendCommand<Invoice>(request, 'create_invoice', {
      input: {
        ...syntheticInvoice(party, item, key),
        invoiceDate: date,
        lines: [{ itemId: item.id, packs: '', qty: '1', ratePaise }],
      },
    });
  // The sale of the issue: 38,000 + 27,000 + 21,000 with a cost, the rest not.
  const sales: [Item, string][] = [
    [cup, '3800000'],
    [bag, '2700000'],
    [foil, '2100000'],
    [spoon, '800000'],
    [tissue, '300000'],
    [straw, '300000'],
  ];
  const bills = new Map<string, Invoice>();
  for (const [item, rate] of sales)
    bills.set(item.id, await sell(item, rate, today(), `sale-${item.id}`));
  const [year, month] = today().split('-').map(Number);
  const lastYear = `${month < 4 ? year - 1 : year}-03-31`;
  const early = await sell(spoon, '100000', lastYear, 'last-year');
  await backendCommand(request, 'save_item_costs', {
    input: {
      idempotencyKey: 'first-costs',
      lines: [
        { itemId: cup.id, costPaise: '10800' },
        { itemId: foil.id, costPaise: '22400' },
      ],
    },
  });
  await backendCommand(request, 'save_opening_stock', {
    input: {
      idempotencyKey: 'bag-stock',
      startDate: today(),
      lines: [{ itemId: bag.id, qty: '10', costRatePaise: '11800' }],
    },
  });
  const profit = (item: Item) =>
    backendCommand<InvoiceProfit>(request, 'invoice_profit', {
      invoiceId: bills.get(item.id)!.id,
    });
  expect((await profit(spoon)).bill.status).toBe('MISSING');

  // Open it from "Open anything", as a user does.
  await page.goto('/');
  await page.locator('.app-shell').waitFor();
  await page.keyboard.press('Control+K');
  await page.keyboard.type('item costs');
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('heading', { name: 'Item costs', exact: true }),
  ).toBeVisible();
  const known = page.getByTestId('cost-known');
  await expect(known).toHaveText('Cost is set for 86% of your sale.');
  const sheet = page.getByRole('region', { name: 'Item costs list' });
  await expect(sheet.getByRole('row')).toHaveCount(7);
  await expect(sheet.getByRole('row', { name: bag.name })).toContainText(
    '₹118.00 / pcs',
  );
  // Items that have a cost offer it to their old bills, on their own button.
  await expect(
    page.getByRole('button', { name: 'Give cost to 3 old bills', exact: true }),
  ).toBeVisible();

  const box = (item: Item) =>
    sheet.getByRole('textbox', { name: `Cost ${item.name}`, exact: true });
  await expect(box(spoon)).toBeFocused();
  await page.keyboard.type('5000');
  await expect(
    page.getByText('1 old bill will get this cost as Estimated.'),
  ).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(box(tissue)).toBeFocused();
  await page.keyboard.type('2000');
  await expect(
    page.getByText('2 old bills will get these costs as Estimated.'),
  ).toBeVisible();

  // Typed costs are never lost without a question.
  await page.keyboard.press('Escape');
  const question = page.getByRole('dialog', { name: 'Discard changes?' });
  await expect(question).toContainText('This cost list is not saved.');
  await page.keyboard.press('Escape');
  await expect(question).toHaveCount(0);
  await expect(box(tissue)).toHaveValue('2000');

  await page.keyboard.press('F8');
  await expect(
    page.getByText('Last saved: 2 costs · 2 old bills with Estimated cost', {
      exact: true,
    }),
  ).toBeVisible();
  await expect(known).toHaveText('Cost is set for 97% of your sale.');
  expect((await profit(spoon)).bill).toMatchObject({
    status: 'ESTIMATED',
    profitPaise: '300000',
  });
  // Last year's bill is before "Bills from"; Straw still has no cost.
  const old = await backendCommand<InvoiceProfit>(request, 'invoice_profit', {
    invoiceId: early.id,
  });
  expect(old.bill.status).toBe('MISSING');
  expect((await profit(straw)).bill.status).toBe('MISSING');
  // A new bill has its cost at once.
  const next = await sell(spoon, '900000', today(), 'new-bill');
  bills.set(spoon.id, next);
  expect((await profit(spoon)).bill.status).toBe('ESTIMATED');

  // The items that had a cost before: one press for their old bills.
  await page
    .getByRole('button', { name: 'Give cost to 3 old bills', exact: true })
    .click();
  await expect(
    page.getByText('Last saved: 3 old bills with Estimated cost', {
      exact: true,
    }),
  ).toBeVisible();
  expect((await profit(bag)).bill).toMatchObject({
    status: 'ESTIMATED',
    costPaise: '11800',
  });

  // A changed cost offers the bills with the old one; they stay without a tick.
  await box(tissue).fill('2100');
  const also = page.getByRole('checkbox', {
    name: 'Also change 1 bill with an old cost',
  });
  await expect(also).not.toBeChecked();
  await also.check();
  await expect(
    page.getByText('1 old bill will get this cost as Estimated.'),
  ).toBeVisible();
  await page.keyboard.press('F8');
  await expect(
    page.getByText('Last saved: 1 cost · 1 old bill with Estimated cost', {
      exact: true,
    }),
  ).toBeVisible();
  expect((await profit(tissue)).bill.costPaise).toBe('210000');

  const list = await backendCommand<ItemCostList>(request, 'item_costs');
  expect(list.rows.map((row) => row.status)).toEqual([
    'ESTIMATED',
    'AVERAGE',
    'ESTIMATED',
    'ESTIMATED',
    'ESTIMATED',
    'MISSING',
  ]);
});

test('item costs: Fix cost, the filter, and every window size fits', async ({
  page,
  request,
}, info) => {
  const { items } = await seedMasters(request);
  await backendCommand(request, 'save_opening_stock', {
    input: {
      idempotencyKey: 'stock',
      startDate: today(),
      lines: [
        { itemId: items[0].id, qty: '100', costRatePaise: '108' },
        { itemId: items[1].id, qty: '5', costRatePaise: null },
      ],
    },
  });
  await page.goto('/');
  await goToPage(page, 'Home');
  // Home says Cost missing; its button opens only the items that need a cost.
  await page.getByRole('button', { name: 'Fill costs', exact: true }).click();
  const sheet = page.getByRole('region', { name: 'Item costs list' });
  await expect(page.getByText('4 of 5 items', { exact: true })).toBeVisible();
  await page
    .getByRole('combobox', { name: 'Items to show' })
    .selectOption('All items');
  const fix = sheet.getByRole('button', {
    name: `Fix cost for ${items[0].name}`,
    exact: true,
  });
  await fix.click();
  await expect(
    page.getByRole('dialog', { name: `Fix cost: ${items[0].name}` }),
  ).toContainText('average cost ₹1.08');
  await page.keyboard.press('Escape');
  await expect(fix).toBeFocused();

  // Stock without a cost: the same box fixes the stock value.
  const box = sheet.getByRole('textbox', {
    name: `Cost ${items[1].name}`,
    exact: true,
  });
  await box.fill('4');
  await assertNoSeriousAccessibilityIssues(page);
  for (const [width, height] of [
    [1024, 768],
    [1366, 768],
    [1920, 992],
  ]) {
    await page.setViewportSize({ width, height });
    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
    expect(overflow, `${width} px wide`).toBeLessThanOrEqual(0);
    // Every row is one line, and the whole Status column is on the screen.
    for (const row of await sheet.getByRole('row').all())
      expect((await row.boundingBox())!.height).toBeLessThanOrEqual(48);
    expect(
      await sheet.evaluate((node) => node.scrollWidth - node.clientWidth),
    ).toBeLessThanOrEqual(0);
    await expect(
      page.getByRole('button', { name: 'Save costs', exact: true }),
    ).toBeInViewport();
    await page.screenshot({
      path: info.outputPath(`item-costs-${width}.png`),
    });
  }
  await box.focus();
  await page.keyboard.press('Control+S');
  await expect(
    page.getByText('Last saved: 1 cost', { exact: true }),
  ).toBeVisible();
  await expect(sheet.getByRole('row', { name: items[1].name })).toContainText(
    '₹4.00 / pcsAverage',
  );
  await goToPage(page, 'Opening stock');
  await expect(
    page.getByRole('heading', { name: 'Opening stock', exact: true }),
  ).toBeVisible();
});
