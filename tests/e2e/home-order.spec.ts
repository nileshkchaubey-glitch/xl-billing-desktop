import { expect, test, type Page } from '@playwright/test';
import {
  assertNoSeriousAccessibilityIssues,
  backendCommand,
  goToPage,
  seedMasters,
  syntheticInvoice,
} from './helpers';

const order = (page: Page) =>
  page.locator('[data-part]').evaluateAll((parts) =>
    parts
      .map((part) => ({
        name: part.getAttribute('data-part'),
        box: part.getBoundingClientRect(),
      }))
      .map(({ name, box }) => ({ name, x: box.x, y: box.y + scrollY })),
  );
const names = async (page: Page) =>
  (await order(page)).map(({ name }) => name).join(' ');
const normal = 'now sale plan insights stock recent';

// #239: the parts of Home go up and down, and stay there on this PC.
test('Home parts: drag, keys, reload, a hidden part and back to the normal order', async ({
  page,
  request,
}, testInfo) => {
  const rendererErrors: string[] = [];
  page.on('pageerror', (error) => rendererErrors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') rendererErrors.push(message.text());
  });
  expect((await request.post('/__test/reset')).ok()).toBe(true);
  await page.clock.setSystemTime(new Date('2026-10-16T05:00:00Z'));
  const { party, items } = await seedMasters(request);
  await backendCommand(request, 'create_invoice', {
    input: syntheticInvoice(party, items[0], 'home-order'),
  });
  // High enough to see all parts, so nothing scrolls while dragging.
  await page.setViewportSize({ width: 1366, height: 1500 });
  await page.goto('/');
  await goToPage(page, 'Home');
  await expect(page.getByText('Last bills').first()).toBeVisible();
  expect(await names(page)).toBe(normal);
  const handle = (name: string) =>
    page.getByRole('button', { name: `Move ${name}`, exact: true });

  // With the mouse: Stock goes above the Planner, on the right side.
  const from = (await handle('Stock').boundingBox())!;
  const to = (await handle('Planner').boundingBox())!;
  await page.mouse.move(from.x + 24, from.y + 10);
  await page.mouse.down();
  await page.mouse.move(from.x + 24, from.y - 20);
  await page.mouse.move(to.x + 24, to.y + 8, { steps: 6 });
  await expect(page.locator('.home-drop')).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('home-order-drag.png') });
  await page.mouse.up();
  await expect(page.getByText('Order of Home saved')).toBeVisible();
  await expect(page.locator('.home-drop')).toHaveCount(0);
  expect(await names(page)).toBe('now sale stock plan insights recent');

  // Esc puts the part back, and Home stays open.
  await page.mouse.move(to.x + 24, to.y + 10);
  await page.mouse.down();
  await page.mouse.move(to.x + 24, to.y + 400, { steps: 4 });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(page.getByRole('heading', { name: 'Home' })).toBeVisible();
  expect(await names(page)).toBe('now sale stock plan insights recent');

  // With the keys: Last bills goes to the top.
  await handle('Last bills').focus();
  await page.keyboard.press('Home');
  await expect(handle('Last bills')).toBeFocused();
  const mine = 'recent now sale stock plan insights';
  expect(await names(page)).toBe(mine);

  // It stays after the app opens again, also with a part hidden.
  await expect
    .poll(() => backendCommand<string[]>(request, 'get_home_order'))
    .toEqual(mine.split(' '));
  await page.reload();
  await goToPage(page, 'Home');
  await expect.poll(() => names(page)).toBe(mine);
  await page.getByRole('button', { name: /^Choose what shows/ }).click();
  await page.getByRole('switch', { name: 'Planner' }).click();
  expect(await names(page)).toBe('recent now sale stock insights');
  await page.getByRole('switch', { name: 'Planner' }).click();
  expect(await names(page)).toBe(mine);
  await page.keyboard.press('Escape');

  // A click on a card opens its page as before.
  await page.getByRole('button', { name: /^To pay/ }).click();
  await expect(
    page.getByRole('heading', { name: 'Payment-Out', exact: true }),
  ).toBeVisible();
  await goToPage(page, 'Home');

  for (const [width, height] of [
    [1024, 768],
    [1366, 768],
    [1920, 1080],
  ]) {
    await page.setViewportSize({ width, height });
    const wide = await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    );
    expect(wide, `${width}`).toBeLessThanOrEqual(0);
    // No handle lies on a word or a button.
    const covered = await page.evaluate(() =>
      [...document.querySelectorAll('.home-grip')].flatMap((grip) => {
        const a = grip.getBoundingClientRect();
        return [
          ...document.querySelectorAll(
            '.home-page :is(h1, h2, strong, input, select, .home-now-icon, button:not(.home-grip))',
          ),
        ]
          .filter((one) => {
            const b = one.getBoundingClientRect();
            return (
              a.left < b.right &&
              b.left < a.right &&
              a.top < b.bottom &&
              b.top < a.bottom
            );
          })
          .map((one) => `${grip.ariaLabel}: ${one.textContent}`);
      }),
    );
    expect(covered, `${width}`).toEqual([]);
    const seen = await order(page);
    // From top to bottom; in a wide window the sale has the rest beside it.
    if (width < 1280)
      expect(seen.map(({ y }) => y)).toEqual(
        seen.map(({ y }) => y).sort((a, b) => a - b),
      );
    else expect(seen[3].y).toBeCloseTo(seen[2].y, 0);
    await page.screenshot({
      path: testInfo.outputPath(`home-order-${width}.png`),
      fullPage: true,
    });
  }
  await assertNoSeriousAccessibilityIssues(page);

  await page.getByRole('button', { name: /^Choose what shows/ }).click();
  await page.getByRole('button', { name: 'Normal order' }).click();
  expect(await names(page)).toBe(normal);
  await page.keyboard.press('Escape');
  await page.screenshot({
    path: testInfo.outputPath('home-order-normal.png'),
    fullPage: true,
  });
  // The chart, as Bar and as Table, fills the sale down to its last button.
  for (const kind of ['Table', 'Bar']) {
    await page.getByRole('button', { name: kind, exact: true }).click();
    const empty = await page.evaluate(() => {
      const sale = document.querySelector('.home-sale')!;
      const chart = sale.querySelector('.home-plot, .home-values')!;
      return (
        sale.getBoundingClientRect().bottom -
        chart.getBoundingClientRect().bottom
      );
    });
    expect(empty, kind).toBeLessThan(80);
  }
  expect(rendererErrors).toEqual([]);
});
