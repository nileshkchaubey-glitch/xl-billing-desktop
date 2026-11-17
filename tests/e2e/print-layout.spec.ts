import { expect, test } from '@playwright/test';
import type { Invoice, Item } from '../../packages/contracts';
import { backendCommand, seedMasters, syntheticInvoice } from './helpers';

test('valid long units and large quantities stay inside both A5 template printable widths', async ({
  page,
  request,
}, testInfo) => {
  expect((await request.post('/__test/reset')).ok()).toBe(true);
  const { party } = await seedMasters(request);
  const unit = 'W'.repeat(30); // Maximum supported Unit length; synthetic only.
  const item = await backendCommand<Item>(request, 'create_item', {
    input: {
      name: 'Synthetic long unit',
      unit,
      saleRatePaise: '420',
      qtyPrecision: 0,
      brand: '',
      packing: '',
    },
  });
  const input = syntheticInvoice(party, item, 'long-unit-print-regression');
  input.lines[0].packs = '99999';
  input.lines[0].qty = '9999999';
  const invoice = await backendCommand<Invoice>(request, 'create_invoice', {
    input,
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Sales', exact: true }).click();
  await page
    .getByRole('button', {
      name: `Open invoice ${invoice.invoiceNumber}`,
      exact: true,
    })
    .click();

  await expect(page.getByLabel('Paper size')).toHaveCount(0);
  for (const template of ['classic', 'compact-wholesale-a5']) {
    await page.emulateMedia({ media: 'screen' });
    await page.setViewportSize({ width: 1366, height: 768 });
    await page
      .getByRole('combobox', { name: 'Print template', exact: true })
      .selectOption(template);
    await page.emulateMedia({ media: 'print' });
    // CSS @page reserves 10 mm at both sides. Measure at that actual content
    // width: a desktop-width screenshot would miss this print-only overflow.
    await page.setViewportSize({
      width: Math.floor(((148 - 20) * 96) / 25.4),
      height: 1000,
    });
    const preview = page.getByTestId('invoice-print');
    const dimensions = await preview.evaluate((document) => {
      const bounds = document.getBoundingClientRect();
      const table = document.querySelector('table')!.getBoundingClientRect();
      return {
        left: bounds.left,
        right: bounds.right,
        tableLeft: table.left,
        tableRight: table.right,
        documentWidth: window.document.documentElement.scrollWidth,
        viewportWidth: window.innerWidth,
      };
    });
    expect(dimensions.tableLeft).toBeGreaterThanOrEqual(dimensions.left);
    expect(dimensions.tableRight).toBeLessThanOrEqual(dimensions.right + 1);
    expect(dimensions.documentWidth).toBeLessThanOrEqual(
      dimensions.viewportWidth,
    );
    await expect(preview.locator('tbody tr')).toHaveCount(1);
    await expect(preview).toContainText(unit);
    await expect(preview).toContainText('₹41,99,95,75,80,004.20');
    await page.pdf({
      path: testInfo.outputPath(`long-unit-${template}-A5.pdf`),
      preferCSSPageSize: true,
      printBackground: true,
    });
  }
});
