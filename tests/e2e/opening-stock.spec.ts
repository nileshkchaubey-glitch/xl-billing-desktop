import { expect, test } from '@playwright/test';
import type {
  ItemStockList,
  StockMovementPage,
} from '../../packages/contracts';
import {
  assertNoSeriousAccessibilityIssues,
  backendCommand,
  goToPage,
  seedMasters,
} from './helpers';

test.beforeEach(async ({ request }) => {
  expect((await request.post('/__test/reset')).ok()).toBe(true);
});

// #94: Opening Stock screen through the real SQLite bridge.
test('opening stock: blank cost shows Cost missing, preview totals, one atomic save', async ({
  page,
  request,
}) => {
  const { items } = await seedMasters(request);
  const biscuits = items[0];
  const rice = items[2];
  await page.goto('/');
  await goToPage(page, 'Opening stock');
  await expect(
    page.getByRole('heading', { name: 'Opening stock', exact: true }),
  ).toBeVisible();
  const startDate = page.getByRole('textbox', {
    name: 'Stock start date',
    exact: true,
  });
  await expect(startDate).toBeFocused();
  await expect(startDate).toHaveValue(/^\d{2}\/\d{2}\/\d{4}$/);

  const grid = page.getByRole('region', {
    name: 'Opening stock items',
    exact: true,
  });
  await grid
    .getByRole('textbox', { name: `Qty ${biscuits.name}`, exact: true })
    .fill('10');
  await expect(
    grid.getByRole('row', { name: new RegExp(biscuits.name) }),
  ).toContainText('Cost missing');
  await grid
    .getByRole('textbox', { name: `Qty ${rice.name}`, exact: true })
    .fill('2.4');
  await grid
    .getByRole('textbox', { name: `Cost rate ${rice.name}`, exact: true })
    .fill('12.50');
  await expect(
    grid.getByRole('row', { name: new RegExp(rice.name) }),
  ).toContainText('₹30.00');
  const totals = page.locator('.opening-stock-totals');
  await expect(totals).toContainText('2 items to save');
  await expect(totals).toContainText('Value (preview) ₹30.00');
  await expect(totals).toContainText('1 cost missing');

  // CSV preview flags an unknown item and saves nothing.
  await page
    .getByLabel('Import opening stock CSV for preview', { exact: true })
    .setInputFiles({
      name: 'opening-stock.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(
        'item_name,qty,cost_rate\nNo Such Synthetic Item,1,1\n',
      ),
    });
  const preview = page.getByRole('dialog', {
    name: 'Check the CSV before using it',
  });
  await expect(preview).toContainText('Unknown item name');
  await expect(
    preview.getByRole('button', { name: 'Use 1 line', exact: true }),
  ).toBeDisabled();
  await preview.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // The focused row stays above the sticky Save bar (WCAG 2.2, 2.4.11).
  await page.setViewportSize({ width: 1024, height: 768 });
  const lastQty = grid.getByRole('textbox', {
    name: `Qty ${items[4].name}`,
    exact: true,
  });
  await lastQty.focus();
  const rowBox = await grid
    .getByRole('row', { name: new RegExp(items[4].name) })
    .boundingBox();
  const barBox = await page.locator('.opening-stock-actions').boundingBox();
  expect(rowBox).not.toBeNull();
  expect(barBox).not.toBeNull();
  expect(rowBox!.y + rowBox!.height).toBeLessThanOrEqual(barBox!.y);
  await page.setViewportSize({ width: 1366, height: 768 });

  await page.keyboard.press('F8');
  await expect(
    page.getByText('Opening stock saved · 2 items · ₹30.00 · 1 cost missing', {
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByText('Last saved: 2 items · ₹30.00 · 1 cost missing', {
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.getByText(/^Stock started on /)).toBeVisible();
  await expect(
    grid.getByRole('textbox', { name: `Qty ${rice.name}`, exact: true }),
  ).toHaveCount(0);
  await expect(
    grid.getByRole('row', { name: new RegExp(rice.name) }),
  ).toContainText('Already started');

  const stock = await backendCommand<ItemStockList>(request, 'item_stock');
  expect(stock.startDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  const byId = new Map(stock.rows.map((row) => [row.itemId, row]));
  expect(byId.get(rice.id)).toMatchObject({
    hasOpening: true,
    valuePaise: '3000',
    costMissing: false,
  });
  expect(byId.get(biscuits.id)).toMatchObject({
    hasOpening: true,
    valuePaise: '0',
    costMissing: true,
  });
  expect(byId.get(items[1].id)).toMatchObject({ hasMovements: false });
  const movements = await backendCommand<StockMovementPage>(
    request,
    'item_stock_movements',
    { filter: { itemId: rice.id, offset: 0, limit: 10 } },
  );
  expect(movements.totalRows).toBe(1);
  expect(movements.rows[0].kind).toBe('OPENING');
});

// #136: typed work is never lost without a question, and nothing is cut off.
test('opening stock: the Discard question, and every window size fits', async ({
  page,
  request,
}) => {
  const { items } = await seedMasters(request);
  await page.goto('/');
  await goToPage(page, 'Opening stock');
  const qty = page.getByRole('textbox', {
    name: `Qty ${items[0].name}`,
    exact: true,
  });
  await qty.fill('10');
  for (const leave of [
    () => page.keyboard.press('Escape'),
    () => goToPage(page, 'Items'),
  ]) {
    await leave();
    const question = page.getByRole('dialog', { name: 'Discard changes?' });
    await expect(question).toContainText('The opening stock is not saved.');
    await question.getByRole('button', { name: 'Keep editing' }).click();
    await expect(question).toHaveCount(0);
    await expect(qty).toHaveValue('10');
  }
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
    await expect(
      page.getByRole('button', { name: 'Save opening stock', exact: true }),
    ).toBeInViewport();
  }
  // The keys work from the page, not from the sidebar.
  await qty.focus();
  await page.keyboard.press('F8');
  await expect(page.getByText(/^Last saved: 1 item/)).toBeVisible();
});
