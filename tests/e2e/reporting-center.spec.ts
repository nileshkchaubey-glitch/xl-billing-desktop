import { expect, test } from '@playwright/test';
import {
  assertNoSeriousAccessibilityIssues,
  backendCommand,
  goToPage,
  seedMasters,
  syntheticInvoice,
} from './helpers';

for (const [width, height] of [
  [1024, 680],
  [1280, 720],
  [1366, 768],
  [1920, 1080],
]) {
  test(`Reporting Center fits a ${width} × ${height} desktop`, async ({
    page,
    request,
  }, testInfo) => {
    await page.setViewportSize({ width, height });
    await page.clock.setFixedTime(new Date('2026-10-16T06:00:00Z'));
    expect((await request.post('/__test/reset')).ok()).toBe(true);
    const { party, items } = await seedMasters(request);
    for (let index = 0; index < 24; index += 1) {
      await backendCommand(request, 'create_invoice', {
        input: syntheticInvoice(party, items[0], `qa-p3-layout-${index}`),
      });
    }

    await page.goto('/');
    await goToPage(page, 'Reports');
    const picker = page.getByRole('group', { name: 'Choose a report' });
    await expect(picker.getByRole('region')).toHaveCount(6);
    await page.screenshot({
      path: testInfo.outputPath('grouped-navigation.png'),
    });

    const salesGroup = picker.getByRole('region', { name: 'Sales' });
    const sales = salesGroup.getByRole('button', { name: 'Sale Report' });
    await sales.focus();
    await page.keyboard.press('Enter');
    await expect(sales).toHaveAttribute('aria-pressed', 'true');
    await expect(
      page.getByRole('region', { name: 'Report workspace' }),
    ).toBeFocused();
    await page.keyboard.press('Tab');
    const partyBox = page.getByRole('combobox', { name: 'Party', exact: true });
    await expect(partyBox).toBeFocused();
    await partyBox.fill('synthetic');
    await partyBox.press('Escape');
    await expect(partyBox).toBeFocused();
    await expect(partyBox).toHaveValue('All parties');
    await page.getByRole('button', { name: 'Run report' }).click();
    const records = page.getByRole('region', { name: 'Report records' });
    // Headings, 24 bills and the Total row: 24 × 25 × ₹4.20.
    await expect(records.getByRole('row')).toHaveCount(26);
    await expect(records.locator('tfoot')).toContainText('Total (24 rows)');
    await expect(records.locator('tfoot')).toContainText('₹2,520.00');
    await expect(
      page.getByRole('region', { name: 'Applied report filters' }),
    ).toContainText('Sale Report');
    const amounts = records.getByRole('columnheader', {
      name: 'Total',
      exact: true,
    });
    await expect(amounts).toHaveCSS('text-align', 'right');
    await records.focus();
    await records.evaluate((node) => {
      node.scrollTop = node.scrollHeight;
    });
    await expect
      .poll(() =>
        amounts.evaluate((header) => {
          const scroller = header.closest('.report-scroll')!;
          return {
            scrolled: scroller.scrollTop > 0,
            headerVisible:
              Math.abs(
                header.getBoundingClientRect().top -
                  scroller.getBoundingClientRect().top,
              ) <= 2,
          };
        }),
      )
      .toEqual({ scrolled: true, headerVisible: true });
    await page.screenshot({
      path: testInfo.outputPath('financial-results.png'),
    });

    const tips = picker.getByRole('region', { name: 'Business tips' });
    await tips.getByRole('button', { name: 'Top Selling Items' }).click();
    await page.getByRole('button', { name: 'Run report', exact: true }).click();
    const trends = page
      .getByRole('region', { name: 'Demand ranking results' })
      .getByRole('table');
    await expect(trends).toBeVisible();
    await expect(trends.getByRole('columnheader', { name: 'Rank' })).toHaveCSS(
      'white-space',
      'nowrap',
    );
    await expect(
      page.getByRole('region', { name: 'Applied filters' }),
    ).toContainText('Period before');
    await expect(
      page.getByRole('region', { name: 'Report workspace' }),
    ).toContainText('No old records were brought in.');
    await trends.evaluate((table) => {
      table.closest('.report-scroll')?.scrollIntoView({ block: 'nearest' });
    });
    expect(
      await page.evaluate(() => {
        const content = document.getElementById('main-content')!;
        return [
          document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
          content.scrollWidth - content.clientWidth,
        ];
      }),
    ).toEqual([0, 0]);
    await expect(trends.locator('..')).toHaveCSS('overflow-x', 'auto');
    await page.screenshot({ path: testInfo.outputPath('demand-results.png') });
    if (width !== 1366) return;
    // The other Business tips in the same layout: no hard-to-read text.
    await assertNoSeriousAccessibilityIssues(page);
    for (const [name, file] of [
      ['Business Summary', 'business-summary.png'],
      ['Best Customers / Buying less', 'best-customers.png'],
      ['Items to order again', 'order-again.png'],
    ]) {
      await tips.getByRole('button', { name }).click();
      const run = page.getByRole('button', { name: 'Run report', exact: true });
      if (name !== 'Business Summary') await run.click();
      await expect(page.locator('.report-page tbody tr').first()).toBeVisible();
      await assertNoSeriousAccessibilityIssues(page);
      await page.screenshot({ path: testInfo.outputPath(file) });
    }
  });
}
