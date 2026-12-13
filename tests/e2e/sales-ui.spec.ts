import { expect, test } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import type { Invoice, Party } from '../../packages/contracts';
import {
  assertNoSeriousAccessibilityIssues,
  backendCommand,
  seedMasters,
  syntheticInvoice,
} from './helpers';

const stage = process.env.XL_SALES_CAPTURE_STAGE ?? 'v2';
const directory = `artifacts/sales-ui/${stage}`;

test.beforeEach(async ({ request }) => {
  expect((await request.post('/__test/reset')).ok()).toBe(true);
});

async function seedSales(request: Parameters<typeof seedMasters>[0]) {
  const { party, items } = await seedMasters(request);
  const longParty = await backendCommand<Party>(request, 'create_party', {
    input: {
      name: `Synthetic Long Party ${'Wholesale Customer '.repeat(7)}`,
      address: 'Fictional only',
      city: 'Sample',
      phone: '',
    },
  });
  const invoices: Invoice[] = [];
  for (let index = 0; index < 28; index++) {
    const input = syntheticInvoice(
      index === 4 ? longParty : party,
      items[0],
      `sales-ui-${index}`,
    );
    input.invoiceDate = `2026-10-${String(28 - index).padStart(2, '0')}`;
    input.receivedPaise =
      index === 3 || index === 27
        ? '0'
        : index % 3 === 0
          ? '10500'
          : index % 3 === 1
            ? '5000'
            : '0';
    if (index === 27) {
      input.lines[0].qty = '9999999';
      input.lines[0].packs = '99999';
    }
    const saved = await backendCommand<Invoice>(request, 'create_invoice', {
      input,
    });
    invoices.push(
      index === 3
        ? await backendCommand<Invoice>(request, 'cancel_invoice', {
            input: {
              invoiceId: saved.id,
              expectedRevision: 1,
              idempotencyKey: 'sales-ui-cancel',
              reason: 'Synthetic cancelled fixture',
            },
          })
        : saved,
    );
  }
  await backendCommand(request, 'save_preferences', {
    input: {
      density: 'COMPACT',
      salesColumns: 'DETAILED',
      entryColumns: 'STANDARD',
    },
  });
  return { invoices, longParty };
}

for (const viewport of [
  { width: 1024, height: 768 },
  { width: 1366, height: 768 },
  { width: 1920, height: 1080 },
]) {
  test(`Sales visual checkpoint ${viewport.width}x${viewport.height}`, async ({
    page,
    request,
  }) => {
    const { invoices, longParty } = await seedSales(request);
    await page.setViewportSize(viewport);
    await page.goto('/');
    await page.getByRole('button', { name: 'Sales', exact: true }).click();
    await expect(page.locator('.sales-table tbody tr')).toHaveCount(25);
    await expect(page.getByText(longParty.name, { exact: true })).toBeVisible();
    await expect(
      page.getByRole('button', { name: /New Sale/, exact: true }).last(),
    ).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(viewport.width);
    await mkdir(directory, { recursive: true });
    await page.screenshot({
      path: `${directory}/sales-${viewport.width}.png`,
      fullPage: true,
    });
    await assertNoSeriousAccessibilityIssues(page);

    await page
      .getByLabel('Search invoices')
      .fill('no matching synthetic record');
    await expect(
      page.getByText('No invoices match these filters.', { exact: true }),
    ).toBeVisible();
    await page
      .getByRole('button', { name: 'Reset search and filters', exact: true })
      .click();
    await page
      .getByRole('button', { name: 'Filters & view', exact: true })
      .click();
    await page.getByLabel('Invoice source').selectOption('IMPORTED');
    await expect(
      page.getByText('No invoices match these filters.', { exact: true }),
    ).toBeVisible();
    await page.getByLabel('Invoice source').selectOption('DESKTOP');
    await expect(page.locator('.sales-table tbody tr')).toHaveCount(25);
    await page.getByLabel('Invoice source').selectOption('ALL');
    await page.getByLabel('Invoice status').selectOption('Cancelled');
    await expect(page.locator('.sales-table tbody tr')).toHaveCount(1);
    await expect(page.locator('.sales-balance')).toHaveText('₹0.00');
    await page.getByLabel('Invoice status').selectOption('ALL');
    await page.getByLabel('Invoice from date').fill('2026-10-28');
    await page.getByLabel('Invoice to date').fill('2026-10-28');
    await expect(page.locator('.sales-table tbody tr')).toHaveCount(1);
    await page
      .getByRole('button', { name: 'Clear filters', exact: true })
      .click();
    // Column funnel filter (#47 step C).
    await page
      .getByRole('button', { name: 'Filter Invoice', exact: true })
      .click();
    await page
      .getByRole('dialog', { name: 'Filter Invoice' })
      .getByLabel('Invoice contains')
      .fill(invoices[27].invoiceNumber);
    await page.keyboard.press('Enter');
    await expect(page.locator('.sales-table tbody tr')).toHaveCount(1);
    await expect(
      page.getByRole('button', { name: 'Filter Invoice (on)', exact: true }),
    ).toBeFocused();
    await page
      .getByRole('button', { name: 'Clear filters', exact: true })
      .click();
    await page
      .getByRole('button', { name: 'Sort by Total', exact: true })
      .click();
    await expect(
      page.getByRole('columnheader', { name: /Total/ }),
    ).toHaveAttribute('aria-sort', 'ascending');
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(page.getByText('Page 2 of 2', { exact: true })).toBeVisible();
    await expect(page.locator('.sales-table tbody tr')).toHaveCount(3);
    const huge = page
      .locator('.sales-table tbody tr')
      .filter({ hasText: invoices[27].invoiceNumber });
    await expect(huge.locator('.sales-balance')).toHaveText(
      '₹41,99,95,75,80,004.20',
    );
    const scroll = page.getByRole('region', { name: /Sales invoices/ });
    await scroll.focus();
    for (let index = 0; index < 18; index++)
      await page.keyboard.press('ArrowRight');
    const overflow = await scroll.evaluate(
      (node) => node.scrollWidth > node.clientWidth + 1,
    );
    if (viewport.width === 1024) expect(overflow).toBe(true);
    if (overflow)
      expect(await scroll.evaluate((node) => node.scrollLeft)).toBeGreaterThan(
        0,
      );
    else expect(await scroll.evaluate((node) => node.scrollLeft)).toBe(0);
    // Let native arrow-key scrolling reach the original containment threshold.
    await expect
      .poll(() =>
        huge
          .locator('.sales-balance')
          .evaluate(
            (node) =>
              node.getBoundingClientRect().right -
              node.closest('.register-scroll')!.getBoundingClientRect().right,
          ),
      )
      .toBeLessThanOrEqual(1);
    const amountBounds = await huge
      .locator('.sales-balance')
      .evaluate((node) => ({
        cell: node.getBoundingClientRect().right,
        viewport: node.closest('.register-scroll')!.getBoundingClientRect()
          .right,
        following: node.nextElementSibling!.getBoundingClientRect().left,
      }));
    expect(amountBounds.cell).toBeLessThanOrEqual(amountBounds.viewport + 1);
    expect(amountBounds.cell).toBeLessThanOrEqual(amountBounds.following + 1);
    await page.screenshot({
      path: `${directory}/sales-wide-amount-${viewport.width}.png`,
    });
    await page.getByLabel('Search invoices').fill('Synthetic Long Party');
    await expect(page.locator('.sales-table tbody tr')).toHaveCount(1);
    await expect(page.getByText(longParty.name, { exact: true })).toBeVisible();
    await page.getByLabel('Search invoices').fill(invoices[0].invoiceNumber);
    await expect(page.locator('.sales-table tbody tr')).toHaveCount(1);
    await page
      .getByRole('button', {
        name: `Open invoice ${invoices[0].invoiceNumber}`,
        exact: true,
      })
      .press('Enter');
    await expect(
      page.getByRole('button', { name: 'Print invoice', exact: true }),
    ).toBeVisible();
    await expect(page.getByTestId('invoice-print')).toContainText(
      invoices[0].invoiceNumber,
    );
  });
}

test('Sales view preferences and invoice actions preserve keyboard access', async ({
  page,
  request,
}) => {
  const { invoices } = await seedSales(request);
  await page.goto('/');
  await page.getByRole('button', { name: 'Sales', exact: true }).click();
  await expect(page.getByLabel('Search invoices')).toBeFocused();
  await expect(page.getByLabel('Invoice source')).toBeHidden();
  await page
    .getByRole('button', { name: 'Filters & view', exact: true })
    .click();
  await page.getByRole('button', { name: 'Columns', exact: true }).click();
  await page.keyboard.press('r');
  await expect(
    page.getByRole('menuitemcheckbox', { name: 'Received', exact: true }),
  ).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('columnheader', { name: 'Received', exact: true }),
  ).toBeVisible();
  await page.keyboard.press('End');
  await expect(
    page.getByRole('menuitem', { name: 'Apply', exact: true }),
  ).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('columnheader', { name: /Received/ }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Columns', exact: true }),
  ).toBeFocused();
  await page.getByLabel('Sales row density').selectOption('COMFORTABLE');
  await expect(page.locator('.sales-register')).toHaveAttribute(
    'data-table-density',
    'COMFORTABLE',
  );
  // Owner decision #47: every register has Export CSV, Print and a total row.
  await expect(page.getByRole('button', { name: /Export CSV/ })).toBeEnabled();
  await expect(page.getByRole('button', { name: /^Print$/ })).toBeEnabled();
  await expect(page.locator('.sales-table tfoot tr')).toContainText('Total (');
  await page
    .getByRole('button', {
      name: `Invoice actions for ${invoices[0].invoiceNumber}`,
      exact: true,
    })
    .press('Enter');
  await expect(
    page.getByRole('menuitem', { name: 'Open invoice', exact: true }),
  ).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(
    page.getByRole('button', {
      name: `Invoice actions for ${invoices[0].invoiceNumber}`,
      exact: true,
    }),
  ).toBeFocused();
  await page.keyboard.press('Enter');
  await page
    .getByRole('menuitem', { name: 'Open invoice', exact: true })
    .press('Enter');
  await expect(page.getByTestId('invoice-print')).toContainText(
    invoices[0].invoiceNumber,
  );
});
