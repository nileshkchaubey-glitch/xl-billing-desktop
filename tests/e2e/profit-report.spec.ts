import { expect, test, type Page } from '@playwright/test';
import type { Item, Party } from '../../packages/contracts';
import {
  assertNoSeriousAccessibilityIssues,
  backendCommand,
  chooseReport,
  goToPage,
  seedMasters,
} from './helpers';

// Profit report (#105) through the real Rust bridge: proof 5 of #103, three
// bills with a cost and one without. Synthetic data only.

const iso = (date: Date) =>
  date.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

async function choose(page: Page, label: string, value: string) {
  await page.getByLabel(label, { exact: true }).selectOption({ label: value });
}

const rowsOf = (page: Page, report: string) =>
  page.getByRole('region', { name: `${report} rows`, exact: true });

test('bill wise and item wise profit: sums, losses, a bill without a cost, print and back', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  expect((await request.post('/__test/reset')).ok()).toBe(true);
  const { items, party } = await seedMasters(request);
  const other = await backendCommand<Party>(request, 'create_party', {
    input: { name: 'Profit Party — Synthetic', address: '', phone: '' },
  });
  const [cup, bag, foil, spoon, tissue] = items;
  const today = iso(new Date());
  const [year, month] = today.split('-').map(Number);
  const before = new Date(Date.UTC(year, month - 1, 0)).toISOString();
  const lastMonth = before.slice(0, 10);
  await backendCommand(request, 'save_opening_stock', {
    input: {
      idempotencyKey: 'profit-opening',
      startDate: `${lastMonth.slice(0, 7)}-01`,
      lines: [
        { itemId: cup.id, qty: '1', costRatePaise: '194400' },
        { itemId: bag.id, qty: '1', costRatePaise: '408000' },
        { itemId: foil.id, qty: '1', costRatePaise: '156000' },
        { itemId: tissue.id, qty: '2', costRatePaise: '1000' },
      ],
    },
  });
  const sell = (
    who: Party,
    date: string,
    key: string,
    lines: [Item, string][],
  ) =>
    backendCommand<{ invoiceNumber: string }>(request, 'create_invoice', {
      input: {
        idempotencyKey: `profit-${key}`,
        partyId: who.id,
        invoiceDate: date,
        dueDate: null,
        notes: 'Synthetic QA invoice. Not business data.',
        lines: lines.map(([item, ratePaise]) => ({
          itemId: item.id,
          packs: '',
          qty: '1',
          ratePaise,
        })),
        discount: { kind: 'AMOUNT', value: '0' },
        receivedPaise: '0',
        paymentMethod: 'Cash',
      },
    });
  await sell(party, lastMonth, 'one', [[cup, '220000']]);
  await sell(other, today, 'two', [[bag, '480000']]);
  const loss = await sell(other, today, 'three', [[foil, '150000']]);
  const missing = await sell(party, today, 'four', [
    [spoon, '5000'],
    [cup, '90000'],
  ]);

  await page.goto('/');
  await goToPage(page, 'Reports');
  await chooseReport(page, 'Bill wise Profit');
  // This month first: 4,800 + 1,500 less 4,080 + 1,560.
  await expect(page.getByTestId('profit-total')).toHaveText('₹660.00');
  await choose(page, 'Dates', 'All dates');
  await page.getByRole('button', { name: 'Run report' }).click();
  await expect(page.getByTestId('profit-total')).toHaveText('₹916.00');
  await expect(page.getByTestId('profit-counted')).toHaveText('3 of 4');
  const totals = page.getByRole('region', { name: 'Profit totals' });
  await expect(totals).toContainText('10.8% of sale');
  const bills = rowsOf(page, 'Bill wise Profit');
  await expect(bills.locator('tbody tr')).toHaveCount(4);
  await expect(bills.locator('tbody tr').first()).toContainText(
    missing.invoiceNumber,
  );
  await expect(bills.locator('tbody tr').first()).toContainText('Cost missing');
  await expect(bills.locator('.register-total-row')).toContainText(
    'Total (3 bills)₹8,500.00₹7,584.00₹916.0010.8%',
  );
  await assertNoSeriousAccessibilityIssues(page);
  await page.screenshot({ path: test.info().outputPath('bill-wise.png') });

  // Loss only, and the bill opens with the keyboard. Back shows the same list.
  await choose(page, 'Show', 'Loss only');
  await expect(bills.locator('tbody tr')).toHaveCount(1);
  await expect(bills.locator('tbody tr')).toContainText('-₹60.00-4.0%');
  await bills.getByRole('button', { name: loss.invoiceNumber }).press('Enter');
  await page.getByRole('button', { name: 'Back to Reports' }).click();
  await expect(bills.locator('tbody tr')).toHaveCount(1);
  await expect(bills).toContainText(loss.invoiceNumber);

  // The dates stay in the other three, and every one gives the same sum.
  for (const [report, rows, best] of [
    ['Item wise Profit', 4, bag.name],
    ['Party wise Profit', 2, other.name],
    ['Month wise Profit', 2, today.slice(0, 7).split('-').reverse().join('/')],
  ] as const) {
    await chooseReport(page, report);
    await expect(page.getByTestId('profit-total')).toHaveText('₹916.00');
    const table = rowsOf(page, report);
    await expect(table.locator('tbody tr')).toHaveCount(rows);
    await expect(table.locator('tbody tr').first()).toContainText(best);
    await expect(table.locator('.register-total-row')).toContainText('₹916.00');
  }

  // A new cost of the stock is no part of a bill: its own line below the table.
  await expect(page.locator('.report-sum')).toHaveCount(0);
  await backendCommand(request, 'fix_cost', {
    input: {
      idempotencyKey: 'profit-fix-cost',
      itemId: tissue.id,
      costRatePaise: '1100',
      reason: 'OPENING_MISTAKE',
      note: '',
    },
  });
  await chooseReport(page, 'Item wise Profit');
  await expect(page.locator('.report-sum')).toHaveText(
    'Profit of all counted bills₹916.00Stock corrections (count, adjust, fix cost)₹2.00Profit after these₹918.00',
  );
  await assertNoSeriousAccessibilityIssues(page);
  await page.screenshot({ path: test.info().outputPath('item-wise.png') });
  // The page never scrolls sideways, also in a small window.
  for (const size of [
    { width: 1024, height: 768 },
    { width: 1366, height: 768 },
    { width: 1920, height: 1080 },
  ]) {
    await page.setViewportSize(size);
    expect(
      await page.evaluate(() => {
        const content = document.getElementById('main-content')!;
        return content.scrollWidth - content.clientWidth;
      }),
    ).toBe(0);
  }

  // From the bill without a cost to Item costs.
  await page.getByRole('button', { name: '1 bill needs a cost' }).click();
  await expect(
    page.getByRole('heading', { name: 'Item costs', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('textbox', { name: `Cost ${spoon.name}`, exact: true }),
  ).toBeVisible();
});
