import { expect, test } from '@playwright/test';
import type {
  ItemStockList,
  StockCorrection,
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

// #95: Stock Count, Adjust stock and Fix cost through the real SQLite bridge.
test('stock count: preview, reason required, one numbered save with one ADJUSTMENT row', async ({
  page,
  request,
}) => {
  const { items } = await seedMasters(request);
  const biscuits = items[0];
  const rice = items[2];

  // Before stock starts the page only links to Opening stock.
  await page.goto('/');
  await goToPage(page, 'Stock Count');
  await expect(page.getByText('Stock has not started yet.')).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'Stock count items', exact: true }),
  ).toHaveCount(0);

  await backendCommand<StockCorrection>(request, 'save_opening_stock', {
    input: {
      idempotencyKey: 'e2e-opening-95',
      startDate: new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kolkata',
      }).format(new Date()),
      lines: [
        { itemId: biscuits.id, qty: '30', costRatePaise: '120' },
        { itemId: rice.id, qty: '2.4', costRatePaise: '1250' },
      ],
    },
  });

  await page.reload();
  await goToPage(page, 'Stock Count');
  await expect(
    page.getByRole('heading', { name: 'Stock Count', exact: true }),
  ).toBeVisible();
  const grid = page.getByRole('region', {
    name: 'Stock count items',
    exact: true,
  });
  const counted = grid.getByRole('textbox', {
    name: `Counted ${biscuits.name}`,
    exact: true,
  });
  await expect(counted).toBeFocused();
  await counted.fill('28');
  const row = grid.getByRole('row', { name: new RegExp(biscuits.name) });
  await expect(row).toContainText('-2 pcs');
  await expect(row).toContainText('-₹2.40');
  const totals = page.locator('.stock-count-actions');
  await expect(totals).toContainText('1 item changed');
  await expect(totals).toContainText('Value change (preview) -₹2.40');

  // Reason is required.
  await page.keyboard.press('F8');
  await expect(page.getByRole('alert')).toHaveText(
    'Not saved. Check the reason.',
  );
  const reason = page.getByRole('combobox', { name: 'Reason', exact: true });
  await expect(reason).toBeFocused();
  await expect(reason).toHaveAccessibleDescription(/Choose a reason/);
  await reason.selectOption({ label: 'Damaged' });
  await page.keyboard.press('Control+s');
  await expect(
    page.getByText(
      /^Stock count SC\/\d{4}-\d{2}\/0001 saved · 1 item changed · -₹2\.40$/,
    ),
  ).toBeVisible();
  await expect(
    page.getByText(
      /^Last saved: SC\/\d{4}-\d{2}\/0001 · 1 item changed · -₹2\.40$/,
    ),
  ).toBeVisible();
  await expect(counted).toHaveValue('');
  const history = page.getByRole('region', {
    name: 'Saved stock corrections',
    exact: true,
  });
  await expect(history.getByRole('row').nth(1)).toContainText('Stock count');
  await expect(history.getByRole('row').nth(1)).toContainText('Damaged');

  const stock = await backendCommand<ItemStockList>(request, 'item_stock');
  const byId = new Map(stock.rows.map((item) => [item.itemId, item]));
  // Rust saved the same value as the preview; Rice was not counted.
  expect(byId.get(biscuits.id)).toMatchObject({
    qty: '28',
    valuePaise: '3360',
  });
  expect(byId.get(rice.id)).toMatchObject({ qty: '2.4', valuePaise: '3000' });
  const movements = await backendCommand<StockMovementPage>(
    request,
    'item_stock_movements',
    { filter: { itemId: biscuits.id, offset: 0, limit: 10 } },
  );
  expect(movements.rows.map((movement) => movement.kind).sort()).toEqual([
    'ADJUSTMENT',
    'OPENING',
  ]);
  expect(
    movements.rows.find((movement) => movement.kind === 'ADJUSTMENT'),
  ).toMatchObject({ qty: '-2', valuePaise: '-240', reason: 'Damaged' });
  const riceMovements = await backendCommand<StockMovementPage>(
    request,
    'item_stock_movements',
    { filter: { itemId: rice.id, offset: 0, limit: 10 } },
  );
  expect(riceMovements.totalRows).toBe(1);

  // #136: typed work is never lost without a question.
  await assertNoSeriousAccessibilityIssues(page);
  await counted.fill('27');
  await goToPage(page, 'Items');
  const question = page.getByRole('dialog', { name: 'Discard changes?' });
  await expect(question).toContainText('This stock count is not saved.');
  await question.getByRole('button', { name: 'Keep editing' }).click();
  // Focus goes back to the pressed link a moment later. Wait for it, or it
  // can take Esc away from the field.
  await expect(
    page
      .getByRole('navigation', { name: 'Main navigation', exact: true })
      .getByRole('button', { name: 'Items', exact: true }),
  ).toBeFocused();
  await expect(counted).toHaveValue('27');
  await counted.focus();
  await page.keyboard.press('Escape');
  await question.getByRole('button', { name: 'Discard', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Items', exact: true }),
  ).toBeVisible();

  // Fix cost from the Items register: Esc returns focus, Enter saves.
  await goToPage(page, 'Items');
  const fix = page.getByRole('button', {
    name: `Fix cost for ${biscuits.name}`,
    exact: true,
  });
  await fix.click();
  const dialog = page.getByRole('dialog', {
    name: `Fix cost: ${biscuits.name}`,
  });
  await expect(dialog).toContainText('In app now: 28 pcs');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(fix).toBeFocused();
  await fix.click();
  await dialog
    .getByRole('textbox', { name: 'New average cost ₹ / pcs', exact: true })
    .fill('1.235');
  await expect(dialog).toContainText(
    'Stock value becomes ₹34.58 (+₹0.98, preview); past bills do not change.',
  );
  await dialog
    .getByRole('combobox', { name: 'Reason', exact: true })
    .selectOption({ label: 'Opening mistake' });
  await dialog
    .getByRole('textbox', { name: 'New average cost ₹ / pcs', exact: true })
    .press('Enter');
  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByText(
      `Cost fixed: ${biscuits.name} average ₹1.235 / pcs · value change +₹0.98`,
    ),
  ).toBeVisible();
  const after = await backendCommand<ItemStockList>(request, 'item_stock');
  expect(after.rows.find((item) => item.itemId === biscuits.id)).toMatchObject({
    qty: '28',
    valuePaise: '3458',
  });
});
