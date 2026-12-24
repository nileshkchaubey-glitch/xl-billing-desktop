import { expect, test, type Page } from '@playwright/test';
import type { Party } from '../../packages/contracts';
import {
  backendCommand,
  chooseReport,
  goToPage,
  seedMasters,
  syntheticInvoice,
} from './helpers';

// Lists and reports on paper (#215): whole names and amounts on A4, headings
// on every page, the Total once, no menu and no filters. The bill stays on A5.

const LONG_NAME =
  'Synthetic Maheshwari Catering and Disposable Suppliers Private Limited';
/** Paper inside the 10 mm margins, in CSS pixels. */
const PORTRAIT = 718;
const LANDSCAPE = 1047;

/** Print keeps a copy of the page as it is at that moment. */
async function keepPrints(page: Page) {
  await page.addInitScript(() => {
    const prints: string[] = [];
    Object.assign(window, { __prints: prints });
    window.print = () => {
      const copy = document.documentElement.cloneNode(true) as HTMLElement;
      copy.querySelectorAll('script').forEach((script) => script.remove());
      prints.push(copy.outerHTML);
    };
  });
}

async function printed(page: Page, width: number) {
  const prints = () =>
    page.evaluate(() => (window as unknown as { __prints: string[] }).__prints);
  await expect.poll(async () => (await prints()).length).toBe(1);
  const [html] = await prints();
  const paper = await page.context().newPage();
  await paper.route('**/__print', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html>${html}`,
    }),
  );
  await paper.goto('/__print');
  await paper.emulateMedia({ media: 'print' });
  await paper.setViewportSize({ width, height: 1000 });
  return paper;
}

/** Page counts need one letter width: a build machine without Segoe UI falls
 *  back to a much wider font. Arial, or Liberation Sans of the same width, is
 *  on all of them. */
async function sameLetters(paper: Page) {
  await paper.addStyleTag({
    content: '* { font-family: Arial, "Liberation Sans" !important; }',
  });
}

async function pdfPages(paper: Page, path: string) {
  const pdf = await paper.pdf({
    path,
    preferCSSPageSize: true,
    printBackground: true,
  });
  return [
    ...pdf.toString('latin1').matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g),
  ].map((box) => `${Math.round(+box[1])}x${Math.round(+box[2])}`);
}

/** Words and amounts of the table that are broken or stand off the paper. */
function brokenTexts(paper: Page) {
  return paper.locator('.register-scroll table').evaluate((table) => {
    const found: string[] = [];
    const right = table.parentElement!.getBoundingClientRect().right + 1;
    const texts = document.createTreeWalker(table, NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
      const text = texts.currentNode;
      const cell = text.parentElement!.closest('td, th');
      if (!cell || text.parentElement!.closest('.sr-only')) continue;
      for (const word of text.textContent!.matchAll(/[^\s-]+/g)) {
        const range = document.createRange();
        range.setStart(text, word.index);
        range.setEnd(text, word.index + word[0].length);
        const lines = new Set(
          [...range.getClientRects()]
            .filter((rect) => rect.width > 0)
            .map((rect) => Math.round(rect.top)),
        );
        if (lines.size > 1 || range.getBoundingClientRect().right > right)
          found.push(word[0]);
      }
    }
    return found;
  });
}

test('the Sale list prints on A4 with whole words, the Total once and no filters', async ({
  page,
  request,
}, testInfo) => {
  expect((await request.post('/__test/reset')).ok()).toBe(true);
  const { items } = await seedMasters(request);
  const party = await backendCommand<Party>(request, 'create_party', {
    input: { name: LONG_NAME, address: '', phone: '0000000007' },
  });
  for (let index = 0; index < 60; index += 1) {
    const input = syntheticInvoice(party, items[0], `print-list-${index}`);
    input.lines[0].qty = '1234567';
    await backendCommand(request, 'create_invoice', { input });
  }
  await keepPrints(page);
  await page.goto('/');
  await goToPage(page, 'Sale');
  await page.getByRole('button', { name: 'Print', exact: true }).click();

  const paper = await printed(page, PORTRAIT);
  await expect(paper.locator('tbody tr')).toHaveCount(60);
  expect(await brokenTexts(paper)).toEqual([]);
  // Table headers repeat on every page; a footer group would do the same.
  await expect(paper.locator('thead')).toHaveCSS(
    'display',
    'table-header-group',
  );
  await expect(paper.locator('tfoot')).toHaveCSS('display', 'table-row-group');
  // Chromium leaves a button box out of a repeated heading.
  await expect(paper.locator('thead .sort-header').first()).toHaveCSS(
    'display',
    'contents',
  );
  await expect(paper.getByLabel('Search invoices')).toBeHidden();
  await sameLetters(paper);
  const pages = await pdfPages(paper, testInfo.outputPath('sale-list.pdf'));
  expect(new Set(pages)).toEqual(new Set(['595x842']));
  expect(pages.length).toBeLessThanOrEqual(5);
  await paper.close();

  // The bill itself stays on A5.
  await page.reload();
  await goToPage(page, 'Sale');
  await page
    .getByRole('button', { name: /^Open invoice/ })
    .first()
    .click();
  await expect(page.getByTestId('invoice-print')).toBeVisible();
  expect(await pdfPages(page, testInfo.outputPath('bill.pdf'))).toEqual([
    '420x595',
  ]);
});

test('a report prints without its menu and filters, and a wide one is landscape', async ({
  page,
  request,
}, testInfo) => {
  expect((await request.post('/__test/reset')).ok()).toBe(true);
  const { items } = await seedMasters(request);
  const supplier = await backendCommand<Party>(request, 'create_party', {
    input: {
      name: LONG_NAME,
      address: '',
      phone: '0000000008',
      partyType: 'SUPPLIER',
    },
  });
  for (let index = 0; index < 30; index += 1)
    await backendCommand(request, 'create_purchase', {
      input: {
        idempotencyKey: `print-report-${index}`,
        supplierId: supplier.id,
        supplierBillNo: `RPT-${index}`,
        billDate: '2026-10-15',
        dueDate: null,
        notes: '',
        lines: [
          {
            itemId: items[0].id,
            packs: '',
            qty: '99999',
            rateKind: 'UNIT',
            ratePaise: '9999',
          },
        ],
        discount: { kind: 'AMOUNT', value: '0' },
        otherChargesLabel: '',
        otherChargesPaise: '0',
        roundOffPaise: null,
      },
    });
  await keepPrints(page);
  await page.goto('/');
  await goToPage(page, 'Reports');
  await chooseReport(page, 'Purchase Report');
  await page.getByRole('button', { name: 'Print', exact: true }).click();

  const paper = await printed(page, LANDSCAPE);
  await expect(paper.locator('tbody tr')).toHaveCount(30);
  expect(await brokenTexts(paper)).toEqual([]);
  await expect(
    paper.getByRole('heading', { name: 'Purchase Report', level: 2 }),
  ).toBeVisible();
  await expect(paper.getByPlaceholder('Find a report')).toBeHidden();
  await expect(paper.locator('.report-filter-row')).toBeHidden();
  await expect(paper.getByRole('button', { name: 'Print' })).toHaveCount(0);
  await sameLetters(paper);
  const pages = await pdfPages(paper, testInfo.outputPath('purchases.pdf'));
  expect(new Set(pages)).toEqual(new Set(['842x595']));
  expect(pages.length).toBeLessThanOrEqual(3);
});
