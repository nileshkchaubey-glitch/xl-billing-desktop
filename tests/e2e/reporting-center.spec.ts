import { expect, test } from '@playwright/test';
import { backendCommand, seedMasters, syntheticInvoice } from './helpers';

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
    await page.getByRole('button', { name: 'Reports', exact: true }).click();
    const picker = page.getByRole('group', { name: 'Choose a report' });
    await expect(picker.getByRole('region')).toHaveCount(3);
    await page.screenshot({
      path: testInfo.outputPath('grouped-navigation.png'),
    });

    const salesGroup = picker.getByRole('region', {
      name: 'Sales & Purchase History',
    });
    const sales = salesGroup.getByRole('button', { name: /^Sales Saved/ });
    await sales.focus();
    await page.keyboard.press('Enter');
    await expect(sales).toHaveAttribute('aria-pressed', 'true');
    await expect(
      page.getByRole('region', { name: 'Report workspace' }),
    ).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(
      page.getByRole('combobox', { name: 'Report', exact: true }),
    ).toBeFocused();
    const search = page.getByRole('searchbox', { name: 'Find Party' });
    await search.fill('synthetic');
    await search.press('Escape');
    await expect(search).toBeFocused();
    await expect(search).toHaveValue('');
    await page.getByRole('button', { name: 'Run report' }).click();
    const records = page.getByRole('region', { name: 'Report records' });
    await expect(records.getByRole('row')).toHaveCount(25);
    await expect(
      page.getByRole('region', { name: 'Applied report filters' }),
    ).toContainText('Sales');
    const amounts = records.getByRole('columnheader', { name: 'Debit' });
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

    const intelligence = picker.getByRole('region', {
      name: 'Smart Business Intelligence',
    });
    await intelligence.getByRole('button', { name: /^Demand trends/ }).click();
    await page
      .getByRole('button', { name: /Run (report|comparison)/i })
      .click();
    const trends = page.locator('.demand-trends-table');
    await expect(trends).toBeVisible();
    await expect(trends.getByRole('columnheader', { name: 'Rank' })).toHaveCSS(
      'white-space',
      'nowrap',
    );
    await expect(page.locator('.report-applied')).toContainText('Prior');
    await expect(
      page.getByRole('region', { name: 'Report workspace' }),
    ).toContainText('No import cutoff recorded.');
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
  });
}
