import { expect, test, type Page } from '@playwright/test';
import type { Invoice, Item } from '../../packages/contracts';
import {
  assertNoSeriousAccessibilityIssues,
  backendCommand,
  goToPage,
  seedMasters,
  syntheticInvoice,
} from './helpers';

// Profit on a saved bill and in the Sale list (#104): hidden until Alt+P, hidden
// again after leaving, and never on paper. The bill is the example of #244.

const today = () =>
  new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const SIZES = [
  [1024, 768],
  [1366, 768],
  [1920, 992],
] as const;

test.beforeEach(async ({ request }) => {
  expect((await request.post('/__test/reset')).ok()).toBe(true);
});

/** Words that are on the paper: innerText leaves hidden parts out. */
async function paperText(page: Page) {
  await page.emulateMedia({ media: 'print' });
  const text = await page.locator('body').innerText();
  await page.emulateMedia({ media: 'screen' });
  return text;
}

async function noSideScroll(page: Page) {
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);
}

test('profit of a bill and of the Sale list, only while the eye is open', async ({
  page,
  request,
}, info) => {
  const { party } = await seedMasters(request);
  const make = (name: string, unit: string) =>
    backendCommand<Item>(request, 'create_item', {
      input: {
        name,
        unit,
        saleRatePaise: '100',
        qtyPrecision: 0,
        brand: '',
        packing: '',
      },
    });
  const cup = await make('Demo Paper Cup 150 ml', 'pcs');
  const foil = await make('Demo Foil Container 250 ml', 'pcs');
  const bag = await make('Demo Carry Bag Large', 'kg');
  const spoon = await make('Demo Wooden Spoon', 'pkt');
  await backendCommand(request, 'save_opening_stock', {
    input: {
      idempotencyKey: 'stock',
      startDate: today(),
      lines: [
        { itemId: cup.id, qty: '5000', costRatePaise: '108' },
        { itemId: foil.id, qty: '5000', costRatePaise: '224' },
        { itemId: bag.id, qty: '500', costRatePaise: '11800' },
      ],
    },
  });
  const sell = (key: string, lines: [Item, string, string][], discount = '0') =>
    backendCommand<Invoice>(request, 'create_invoice', {
      input: {
        ...syntheticInvoice(party, lines[0][0], key),
        invoiceDate: today(),
        lines: lines.map(([item, qty, ratePaise]) => ({
          itemId: item.id,
          packs: '',
          qty,
          ratePaise,
        })),
        discount: { kind: 'AMOUNT', value: discount },
      },
    });
  const missing = await sell('missing', [
    [cup, '400', '125'],
    [spoon, '10', '4500'],
  ]);
  const three = await sell(
    'three',
    [
      [cup, '500', '125'],
      [foil, '100', '210'],
      [bag, '10', '14000'],
    ],
    '3500',
  );
  const asked: string[] = [];
  page.on('request', (sent) => {
    const command = /"command":"(profit_report|invoice_profit)"/.exec(
      sent.postData() ?? '',
    );
    if (command) asked.push(command[1]);
  });

  const eye = page.getByRole('button', { name: /^(Show|Hide) profit/ });
  const heading = page.locator('.page-heading');
  const panel = page.getByRole('region', { name: 'Profit', exact: true });
  const column = page.getByRole('columnheader', {
    name: 'Profit',
    exact: true,
  });
  const openBill = (bill: Invoice) =>
    page
      .getByRole('button', { name: `Open invoice ${bill.invoiceNumber}` })
      .click();

  // The Sale list: closed eye, no question to Rust, nothing about profit.
  await page.goto('/');
  await goToPage(page, 'Sale');
  await expect(eye).toHaveText(/Show profit/);
  await expect(column).toHaveCount(0);
  const table = page.locator('#sales-invoice-table');
  const box = page.getByRole('region', { name: /^Sales invoices/ });
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height });
    await noSideScroll(page);
    const closed = await table.boundingBox();
    const headHeight = (await heading.boundingBox())!.height;
    expect(headHeight, `heading in one line at ${width}`).toBeLessThan(60);
    await page.screenshot({
      path: info.outputPath(`sale-list-${width}-hidden.png`),
    });
    await page.keyboard.press('Alt+P');
    await expect(column).toBeVisible();
    await expect(table.locator('tfoot')).toContainText('₹256.00');
    await expect(
      page.getByText('Profit: 1 of 2 bills counted · 1 bill needs a cost'),
    ).toBeVisible();
    await noSideScroll(page);
    // The list stays in its place, and from 1366 px every column fits.
    if (width >= 1366) {
      const open = await table.boundingBox();
      expect(open!.y).toBe(closed!.y);
      expect(open!.height).toBe(closed!.height);
      expect(
        await box.evaluate((node) => node.scrollWidth - node.clientWidth),
      ).toBeLessThanOrEqual(0);
    }
    await page.screenshot({
      path: info.outputPath(`sale-list-${width}-profit.png`),
    });
    if (width === 1366) {
      await assertNoSeriousAccessibilityIssues(page);
      expect(await paperText(page)).not.toMatch(/profit|cost|₹256\.00/i);
    }
    await page.keyboard.press('Alt+P');
    await expect(column).toHaveCount(0);
    expect(await table.boundingBox()).toEqual(closed);
  }
  expect(asked).toEqual(SIZES.map(() => 'profit_report'));
  await page.setViewportSize({ width: 1366, height: 768 });

  // The bill: hidden, then the numbers of the approved example.
  await openBill(three);
  await expect(page.getByTestId('invoice-print')).toBeVisible();
  await expect(eye).toHaveText(/Show profit/);
  await expect(panel).toHaveCount(0);
  expect(asked).toHaveLength(SIZES.length);
  await page.screenshot({ path: info.outputPath('bill-hidden.png') });
  await page.keyboard.press('Alt+P');
  await expect(panel).toContainText('₹256.00');
  await expect(panel).toContainText('11.6% of sale');
  await panel.getByRole('button', { name: 'Explain profit' }).click();
  const explained = page.getByRole('region', { name: 'Explain profit' });
  for (const [name, ...cells] of [
    [cup.name, '₹625.00', '-₹9.79', '500 × ₹1.08 = ₹540.00', '₹75.21'],
    [foil.name, '₹210.00', '-₹3.29', '100 × ₹2.24 = ₹224.00', '-₹17.29'],
    [bag.name, '₹1,400.00', '-₹21.92', '10 × ₹118.00 = ₹1,180.00', '₹198.08'],
    ['Total', '₹2,235.00', '-₹35.00', '₹1,944.00', '₹256.00'],
  ])
    await expect(
      explained.getByRole('row', { name }).getByRole('cell'),
    ).toHaveText(cells);
  await assertNoSeriousAccessibilityIssues(page);
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height });
    await noSideScroll(page);
    expect(
      await explained.evaluate((node) => node.scrollWidth - node.clientWidth),
    ).toBeLessThanOrEqual(0);
    await page.screenshot({
      path: info.outputPath(`bill-${width}-profit.png`),
    });
  }
  await page.setViewportSize({ width: 1366, height: 768 });
  const paper = await paperText(page);
  expect(paper).toContain(three.invoiceNumber);
  expect(paper).not.toMatch(/profit|cost|₹256\.00|₹1,944\.00/i);

  // Leaving hides it: back in the list, and in the same bill again.
  await page.keyboard.press('Escape');
  await expect(eye).toHaveText(/Show profit/);
  await expect(column).toHaveCount(0);
  await openBill(three);
  await expect(eye).toHaveText(/Show profit/);
  await expect(panel).toHaveCount(0);
  await eye.press('Escape');

  // Cost missing: Set cost, type it, F8, and the bill is back with a profit.
  await openBill(missing);
  await page.keyboard.press('Alt+P');
  await expect(panel).toContainText(`1 item has no cost: ${spoon.name}.`);
  await expect(panel).not.toContainText('of sale');
  await page.screenshot({ path: info.outputPath('bill-cost-missing.png') });
  const setCost = panel.getByRole('button', { name: 'Set cost' });
  await setCost.click();
  const cost = page.getByRole('textbox', { name: `Cost ${spoon.name}` });
  await expect(cost).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(
    page.getByRole('heading', { name: missing.invoiceNumber }),
  ).toBeVisible();
  await expect(panel).toHaveCount(0);
  await page.keyboard.press('Alt+P');
  await setCost.click();
  await expect(cost).toBeFocused();
  await page.keyboard.type('38');
  // Typed work is not lost without a question.
  await page.keyboard.press('Escape');
  const question = page.getByRole('dialog', { name: 'Discard changes?' });
  await expect(question).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(question).toHaveCount(0);
  await page.keyboard.press('F8');
  await expect(
    page.getByRole('heading', { name: missing.invoiceNumber }),
  ).toBeVisible();
  await expect(page.getByText(/^Item costs saved · 1 cost/)).toBeVisible();
  await expect(panel).toHaveCount(0);
  await page.keyboard.press('Alt+P');
  // 400 × (1.25 − 1.08) + 10 × (45 − 38).
  await expect(panel).toContainText('₹138.00');
  await expect(panel).toContainText('Estimated');
  await page.keyboard.press('Alt+P');
  await page.keyboard.press('Escape');
  await expect(
    page.getByRole('heading', { name: 'Sales', exact: true }),
  ).toBeVisible();
});
